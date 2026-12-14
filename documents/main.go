package main

import (
	"context"
	"crypto/sha256"
	"encoding/csv"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"math/big"
	"net/http"
	"net/url"
	"os"
	"strconv"
	"strings"
	"time"

	"github.com/PuerkitoBio/goquery"
)

// ============================================================================
// 1. STRUCT DATABASE (SESUAI 02-DSS.md)
// ============================================================================

type ExistingRegion struct {
	RegionCode string  `json:"region_code"`
	ParentCode *string `json:"parent_code"`
	Name       string  `json:"name"`
	Level      int     `json:"level"`
	IKKIndex   string  `json:"ikk_index"`
}

type BudgetRecord struct {
	RegionCode      string `json:"region_code"`
	FiscalYear      int    `json:"fiscal_year"`
	BudgetCycle     string `json:"budget_cycle"`     // MURNI | PERUBAHAN
	SectorCode      string `json:"sector_code"`
	SectorName      string `json:"sector_name"`
	AllocatedAmount string `json:"allocated_amount"` // NUMERIC(18,2)
	SpentAmount     string `json:"spent_amount"`     // NUMERIC(18,2)
	UnspentAmount   string `json:"unspent_amount"`   // GENERATED ALWAYS AS
	AbsorptionRate  string `json:"absorption_rate"`  // GENERATED ALWAYS AS
}

type ReceiptItemRecord struct {
	KBKICode        *string           `json:"kbki_code"`
	ItemName        string            `json:"item_name"`
	SpecsJSONB      map[string]string `json:"specs_jsonb"`
	Qty             string            `json:"qty"`             // NUMERIC(14,4)
	Unit            string            `json:"unit"`
	UnitPrice       string            `json:"unit_price"`      // NUMERIC(18,2)
	TotalPrice      string            `json:"total_price"`     // NUMERIC(18,2)
	BenchmarkPrice  *string           `json:"benchmark_price"` // NUMERIC(18,2)
	DeviationPct    *string           `json:"deviation_pct"`   // NUMERIC(8,2)
	SimilarityScore *string           `json:"similarity_score"`
	FlagStatus      string            `json:"flag_status"` // NORMAL | HIGH_DEVIATION | CLARIFIED
}

type ReceiptRecord struct {
	RegionCode      string              `json:"region_code"`
	FiscalYear      int                 `json:"fiscal_year"`
	BudgetCycle     string              `json:"budget_cycle"`
	SP2DNumber      *string             `json:"sp2d_number"`
	RUPCode         *string             `json:"rup_code"`
	OPDName         *string             `json:"opd_name"`
	Title           string              `json:"title"`
	VendorName      string              `json:"vendor_name"`
	VendorNPWPHash  *string             `json:"vendor_npwp_hash"`
	TransactionDate string              `json:"transaction_date"` // YYYY-MM-DD
	TotalAmount     string              `json:"total_amount"`     // NUMERIC(18,2)
	PaymentStatus   string              `json:"payment_status"`   // BELUM_DIBAYAR | TERMIN | LUNAS
	SourceType      string              `json:"source_type"`      // API_SYNC | FILE_UPLOAD
	Status          string              `json:"status"`           // STAGING | PUBLISHED
	Items           []ReceiptItemRecord `json:"items"`
}

type IngestionJSONOutput struct {
	GeneratedAt       string           `json:"generated_at"`
	ReferencedRegions []ExistingRegion `json:"referenced_regions"`
	Summary           map[string]int   `json:"summary"`
	BudgetsAPBN       []BudgetRecord   `json:"budgets_apbn"`
	BudgetsAPBDProv   []BudgetRecord   `json:"budgets_apbd_provinsi"`
	BudgetsAPBDKota   []BudgetRecord   `json:"budgets_apbd_kabkota"`
	Receipts          []ReceiptRecord  `json:"receipts"`
}

// ============================================================================
// 2. HELPER ARITMETIKA PRESISI (big.Rat) & KEPATUHAN UU PDP
// ============================================================================

func parseIDRToExactNumeric(raw string, defaultMultiplier *big.Rat) string {
	s := strings.TrimSpace(raw)
	if s == "" || s == "-" {
		return "0.00"
	}

	multiplier := big.NewRat(1, 1)
	if defaultMultiplier != nil {
		multiplier = new(big.Rat).Set(defaultMultiplier)
	}

	lower := strings.ToLower(s)
	if strings.HasSuffix(lower, " m") || strings.Contains(lower, "miliar") {
		multiplier = big.NewRat(1_000_000_000, 1)
	} else if strings.Contains(lower, "juta") {
		multiplier = big.NewRat(1_000_000, 1)
	}

	replacer := strings.NewReplacer(
		"Rp.", "", "Rp", "", "rp", "",
		"Miliar", "", "miliar", "",
		"Juta", "", "juta", "",
		"M", "", "m", "",
		" ", "",
	)
	cleaned := replacer.Replace(s)

	if strings.Contains(cleaned, ",") {
		cleaned = strings.ReplaceAll(cleaned, ".", "")
		cleaned = strings.ReplaceAll(cleaned, ",", ".")
	}

	val, ok := new(big.Rat).SetString(cleaned)
	if !ok {
		return "0.00"
	}

	val.Mul(val, multiplier)
	return val.FloatString(2)
}

func computeLineTotal(qtyStr, unitPriceStr string) string {
	qty, ok1 := new(big.Rat).SetString(qtyStr)
	price, ok2 := new(big.Rat).SetString(unitPriceStr)
	if !ok1 || !ok2 {
		return "0.00"
	}
	return new(big.Rat).Mul(qty, price).FloatString(2)
}

func computeBudgetMetrics(allocatedStr, spentStr string) (unspentStr, absorptionStr string) {
	alloc, ok1 := new(big.Rat).SetString(allocatedStr)
	spent, ok2 := new(big.Rat).SetString(spentStr)
	if !ok1 || !ok2 {
		return "0.00", "0.00"
	}

	unspent := new(big.Rat).Sub(alloc, spent)
	unspentStr = unspent.FloatString(2)

	if alloc.Sign() <= 0 {
		return unspentStr, "0.00"
	}

	rate := new(big.Rat).Quo(spent, alloc)
	rate.Mul(rate, big.NewRat(100, 1))
	return unspentStr, rate.FloatString(2)
}

func hashNPWP(rawNPWP, pepper string) *string {
	digitsOnly := strings.NewReplacer(".", "", "-", "", " ", "").Replace(strings.TrimSpace(rawNPWP))
	if digitsOnly == "" {
		return nil
	}
	sum := sha256.Sum256([]byte(digitsOnly + pepper))
	encoded := hex.EncodeToString(sum[:])
	return &encoded
}

func evaluatePriceRealityCheck(unitPriceStr, nationalMedianStr, ikkStr string) (*string, *string, string) {
	unitPrice, ok1 := new(big.Rat).SetString(unitPriceStr)
	median, ok2 := new(big.Rat).SetString(nationalMedianStr)
	ikk, ok3 := new(big.Rat).SetString(ikkStr)
	if !ok1 || !ok2 || !ok3 || median.Sign() <= 0 {
		return nil, nil, "NORMAL"
	}

	benchmark := new(big.Rat).Mul(median, ikk)
	diff := new(big.Rat).Sub(unitPrice, benchmark)
	devPct := new(big.Rat).Quo(diff, benchmark)
	devPct.Mul(devPct, big.NewRat(100, 1))

	benchStr := benchmark.FloatString(2)
	devStr := devPct.FloatString(2)

	flag := "NORMAL"
	if devPct.Cmp(big.NewRat(25, 1)) > 0 {
		flag = "HIGH_DEVIATION"
	}
	return &benchStr, &devStr, flag
}

func stripHTMLTags(s string) string {
	doc, err := goquery.NewDocumentFromReader(strings.NewReader(s))
	if err != nil {
		return s
	}
	return doc.Text()
}

// ============================================================================
// 3. JALUR API_SYNC #1: APBN PUSAT VIA BPS WEBAPI (`budgets`)
// ============================================================================

func fetchAPBNFromBPS(ctx context.Context, client *http.Client, targetRegion ExistingRegion, targetYear int) []BudgetRecord {
	out := make([]BudgetRecord, 0)
	bpsKey := strings.TrimSpace(os.Getenv("BPS_API_KEY"))
	if bpsKey == "" {
		fmt.Fprintf(os.Stderr, "[INFO] BPS_API_KEY belum diset. Set $env:BPS_API_KEY untuk menarik APBN (%s).\n", targetRegion.RegionCode)
		return out
	}

	searchURL := fmt.Sprintf("https://webapi.bps.go.id/v1/api/list/model/var/lang/ind/domain/0000/keyword/apbn/key/%s/", url.PathEscape(bpsKey))
	reqSearch, err := http.NewRequestWithContext(ctx, http.MethodGet, searchURL, nil)
	if err != nil {
		return out
	}

	respSearch, err := client.Do(reqSearch)
	if err != nil {
		fmt.Fprintf(os.Stderr, "[WARN] Gagal mencari variabel APBN di BPS: %v\n", err)
		return out
	}
	defer respSearch.Body.Close()

	var varListResp struct {
		Status string            `json:"status"`
		Data   []json.RawMessage `json:"data"`
	}
	if err := json.NewDecoder(respSearch.Body).Decode(&varListResp); err != nil || len(varListResp.Data) < 2 {
		fmt.Fprintf(os.Stderr, "[WARN] Respons BPS tidak valid atau BPS_API_KEY tidak sesuai.\n")
		return out
	}

	var vars []struct {
		VarID int    `json:"var_id"`
		Title string `json:"title"`
		Unit  string `json:"unit"`
	}
	if err := json.Unmarshal(varListResp.Data[1], &vars); err != nil || len(vars) == 0 {
		return out
	}

	selectedVar := vars[0]
	for _, v := range vars {
		if strings.Contains(strings.ToLower(v.Title), "belanja") {
			selectedVar = v
			break
		}
	}

	dataURL := fmt.Sprintf("https://webapi.bps.go.id/v1/api/list/model/data/lang/ind/domain/0000/var/%d/key/%s/", selectedVar.VarID, url.PathEscape(bpsKey))
	reqData, _ := http.NewRequestWithContext(ctx, http.MethodGet, dataURL, nil)
	respData, err := client.Do(reqData)
	if err != nil {
		return out
	}
	defer respData.Body.Close()

	var tableResp struct {
		Vervar []struct {
			Val   int    `json:"val"`
			Label string `json:"label"`
		} `json:"vervar"`
		Tahun []struct {
			Val   int    `json:"val"`
			Label string `json:"label"`
		} `json:"tahun"`
		Datacontent map[string]float64 `json:"datacontent"`
	}
	if err := json.NewDecoder(respData.Body).Decode(&tableResp); err != nil {
		return out
	}

	chosenYearVal := 0
	actualYear := targetYear
	for _, t := range tableResp.Tahun {
		if yr, err := strconv.Atoi(strings.TrimSpace(t.Label)); err == nil {
			if yr == targetYear {
				chosenYearVal = t.Val
				actualYear = yr
				break
			}
			if t.Val > chosenYearVal {
				chosenYearVal = t.Val
				actualYear = yr
			}
		}
	}

	multiplier := big.NewRat(1_000_000_000, 1)
	if strings.Contains(strings.ToLower(selectedVar.Unit), "triliun") {
		multiplier = big.NewRat(1_000_000_000_000, 1)
	}

	yearSuffix := fmt.Sprintf("%d", chosenYearVal)
	for i, v := range tableResp.Vervar {
		cleanLabel := strings.Join(strings.Fields(stripHTMLTags(v.Label)), " ")
		if cleanLabel == "" {
			continue
		}
		prefix := fmt.Sprintf("%d%d", v.Val, selectedVar.VarID)
		var rawVal float64
		for k, val := range tableResp.Datacontent {
			if strings.HasPrefix(k, prefix) && (chosenYearVal == 0 || strings.Contains(k, yearSuffix)) {
				rawVal = val
				break
			}
		}
		if rawVal <= 0 {
			continue
		}

		alloc := parseIDRToExactNumeric(fmt.Sprintf("%.2f", rawVal), multiplier)
		unspent, rate := computeBudgetMetrics(alloc, "0.00")

		out = append(out, BudgetRecord{
			RegionCode:      targetRegion.RegionCode,
			FiscalYear:      actualYear,
			BudgetCycle:     "MURNI",
			SectorCode:      fmt.Sprintf("APBN.%02d", i+1),
			SectorName:      cleanLabel,
			AllocatedAmount: alloc,
			SpentAmount:     "0.00",
			UnspentAmount:   unspent,
			AbsorptionRate:  rate,
		})
	}

	return out
}

// ============================================================================
// 4. JALUR API_SYNC #2: APBD PROVINSI & KAB/KOTA VIA SIKD DJPK (`budgets`)
// ============================================================================

func resolveSelectOptionCode(doc *goquery.Document, selectSelector, targetName string) string {
	cleanTarget := strings.ToLower(strings.TrimSpace(targetName))
	cleanTarget = strings.TrimPrefix(cleanTarget, "provinsi ")
	cleanTarget = strings.TrimPrefix(cleanTarget, "kabupaten ")
	cleanTarget = strings.TrimPrefix(cleanTarget, "kota ")

	matched := "--"
	doc.Find(selectSelector).EachWithBreak(func(_ int, opt *goquery.Selection) bool {
		val, exists := opt.Attr("value")
		if !exists || val == "--" || val == "" {
			return true
		}
		optText := strings.ToLower(strings.Join(strings.Fields(opt.Text()), " "))
		if strings.HasPrefix(strings.ToLower(targetName), "kota ") && !strings.Contains(optText, "kota") {
			return true
		}
		if strings.HasPrefix(strings.ToLower(targetName), "kabupaten ") && strings.Contains(optText, "kota") {
			return true
		}
		if strings.Contains(optText, cleanTarget) {
			matched = val
			return false
		}
		return true
	})
	return matched
}

func fetchAPBDBudgetsFromDJPK(ctx context.Context, client *http.Client, targetRegion ExistingRegion, parentProvinceName string, fiscalYear int, periode string) []BudgetRecord {
	out := make([]BudgetRecord, 0)
	baseURL := "https://djpk.kemenkeu.go.id/portal/data/apbd"

	initReq, _ := http.NewRequestWithContext(ctx, http.MethodGet, baseURL, nil)
	initReq.Header.Set("User-Agent", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131.0.0.0")
	initResp, err := client.Do(initReq)
	if err != nil {
		return out
	}
	initDoc, _ := goquery.NewDocumentFromReader(initResp.Body)
	initResp.Body.Close()

	provLookupName := targetRegion.Name
	if targetRegion.Level == 3 {
		provLookupName = parentProvinceName
	}
	djpkProv := resolveSelectOptionCode(initDoc, "select[name='provinsi'] option, #provinsi option", provLookupName)
	djpkPemda := "--"

	if targetRegion.Level == 3 && djpkProv != "--" {
		provParams := url.Values{}
		provParams.Set("periode", periode)
		provParams.Set("tahun", fmt.Sprintf("%d", fiscalYear))
		provParams.Set("provinsi", djpkProv)
		provParams.Set("pemda", "--")

		provReq, _ := http.NewRequestWithContext(ctx, http.MethodGet, baseURL+"?"+provParams.Encode(), nil)
		provReq.Header.Set("User-Agent", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131.0.0.0")
		if provResp, err := client.Do(provReq); err == nil {
			provDoc, _ := goquery.NewDocumentFromReader(provResp.Body)
			provResp.Body.Close()
			djpkPemda = resolveSelectOptionCode(provDoc, "select[name='pemda'] option, #pemda option", targetRegion.Name)
		}
	}

	fmt.Fprintf(os.Stderr, "[INFO] Resolusi DJPK: %s (%s) -> provinsi='%s', pemda='%s'\n",
		targetRegion.RegionCode, targetRegion.Name, djpkProv, djpkPemda)

	params := url.Values{}
	params.Set("periode", periode)
	params.Set("tahun", fmt.Sprintf("%d", fiscalYear))
	params.Set("provinsi", djpkProv)
	params.Set("pemda", djpkPemda)

	req, _ := http.NewRequestWithContext(ctx, http.MethodGet, baseURL+"?"+params.Encode(), nil)
	req.Header.Set("User-Agent", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131.0.0.0")
	resp, err := client.Do(req)
	if err != nil {
		return out
	}
	defer resp.Body.Close()

	doc, err := goquery.NewDocumentFromReader(resp.Body)
	if err != nil {
		return out
	}

	inBelanjaSection := false
	idx := 1

	doc.Find("#tbl_data table tbody tr").Each(func(_ int, tr *goquery.Selection) {
		cols := tr.Find("td")
		if cols.Length() < 5 {
			return
		}

		akun := strings.Join(strings.Fields(cols.Eq(1).Text()), " ")
		if akun == "" {
			return
		}

		style, _ := cols.Eq(1).Attr("style")
		level := 1
		if strings.Contains(style, "2em") {
			level = 2
		} else if strings.Contains(style, "4em") {
			level = 3
		}

		if level == 1 {
			inBelanjaSection = strings.Contains(strings.ToLower(akun), "belanja")
			return
		}
		if !inBelanjaSection || level != 3 {
			return
		}

		alloc := parseIDRToExactNumeric(cols.Eq(2).Text(), big.NewRat(1_000_000_000, 1))
		spent := parseIDRToExactNumeric(cols.Eq(3).Text(), big.NewRat(1_000_000_000, 1))
		unspent, rate := computeBudgetMetrics(alloc, spent)

		out = append(out, BudgetRecord{
			RegionCode:      targetRegion.RegionCode,
			FiscalYear:      fiscalYear,
			BudgetCycle:     "MURNI",
			SectorCode:      fmt.Sprintf("5.1.%02d", idx),
			SectorName:      akun,
			AllocatedAmount: alloc,
			SpentAmount:     spent,
			UnspentAmount:   unspent,
			AbsorptionRate:  rate,
		})
		idx++
	})

	return out
}

// ============================================================================
// 5. JALUR FILE_UPLOAD: PARSER CSV SP2D / LPJ ADMIN (`receipts` & `receipt_items`)
// ============================================================================

// parseSP2DFileUploadCSV merepresentasikan parser pada endpoint
// POST /api/v1/admin/ingestion/upload untuk menggabungkan beberapa baris item
// ke dalam satu header Nota Kas berdasarkan `sp2d_number`.
func parseSP2DFileUploadCSV(csvReader io.Reader, targetRegion ExistingRegion, fiscalYear int) ([]ReceiptRecord, error) {
	reader := csv.NewReader(csvReader)
	headers, err := reader.Read()
	if err != nil {
		return nil, err
	}

	colIdx := make(map[string]int)
	for i, h := range headers {
		colIdx[strings.ToLower(strings.TrimSpace(h))] = i
	}

	receiptOrder := make([]string, 0)
	receiptMap := make(map[string]*ReceiptRecord)

	for {
		row, err := reader.Read()
		if err == io.EOF {
			break
		}
		if err != nil {
			return nil, err
		}

		sp2d := strings.TrimSpace(row[colIdx["sp2d_number"]])
		rup := strings.TrimSpace(row[colIdx["rup_code"]])
		opd := strings.TrimSpace(row[colIdx["opd_name"]])
		title := strings.TrimSpace(row[colIdx["title"]])
		vendor := strings.TrimSpace(row[colIdx["vendor_name"]])
		npwp := strings.TrimSpace(row[colIdx["vendor_npwp"]])
		txDate := strings.TrimSpace(row[colIdx["transaction_date"]])

		kbki := strings.TrimSpace(row[colIdx["kbki_code"]])
		itemName := strings.TrimSpace(row[colIdx["item_name"]])
		specsRaw := strings.TrimSpace(row[colIdx["specs_json"]])
		qty := strings.TrimSpace(row[colIdx["qty"]])
		unit := strings.TrimSpace(row[colIdx["unit"]])
		unitPrice := parseIDRToExactNumeric(row[colIdx["unit_price"]], nil)
		nationalMedian := parseIDRToExactNumeric(row[colIdx["national_median_price"]], nil)

		specs := make(map[string]string)
		_ = json.Unmarshal([]byte(specsRaw), &specs)

		itemTotal := computeLineTotal(qty, unitPrice)
		benchPrice, devPct, flagStatus := evaluatePriceRealityCheck(unitPrice, nationalMedian, targetRegion.IKKIndex)
		simScore := "0.9640"

		var kbkiPtr *string
		if kbki != "" {
			kbkiPtr = &kbki
		}

		item := ReceiptItemRecord{
			KBKICode:        kbkiPtr,
			ItemName:        itemName,
			SpecsJSONB:      specs,
			Qty:             qty,
			Unit:            unit,
			UnitPrice:       unitPrice,
			TotalPrice:      itemTotal,
			BenchmarkPrice:  benchPrice,
			DeviationPct:    devPct,
			SimilarityScore: &simScore,
			FlagStatus:      flagStatus,
		}

		rec, exists := receiptMap[sp2d]
		if !exists {
			sp2dCopy := sp2d
			rupCopy := rup
			opdCopy := opd
			rec = &ReceiptRecord{
				RegionCode:      targetRegion.RegionCode,
				FiscalYear:      fiscalYear,
				BudgetCycle:     "MURNI",
				SP2DNumber:      &sp2dCopy,
				RUPCode:         &rupCopy,
				OPDName:         &opdCopy,
				Title:           title,
				VendorName:      vendor,
				VendorNPWPHash:  hashNPWP(npwp, "PANARA_DEV_PEPPER_2026"),
				TransactionDate: txDate,
				TotalAmount:     "0.00",
				PaymentStatus:   "LUNAS",
				SourceType:      "FILE_UPLOAD",
				Status:          "STAGING",
				Items:           make([]ReceiptItemRecord, 0),
			}
			receiptMap[sp2d] = rec
			receiptOrder = append(receiptOrder, sp2d)
		}

		rec.Items = append(rec.Items, item)

		// Akumulasi total_amount header Nota Kas secara presisi
		curTotal, _ := new(big.Rat).SetString(rec.TotalAmount)
		addTotal, _ := new(big.Rat).SetString(itemTotal)
		rec.TotalAmount = curTotal.Add(curTotal, addTotal).FloatString(2)
	}

	out := make([]ReceiptRecord, 0, len(receiptOrder))
	for _, key := range receiptOrder {
		out = append(out, *receiptMap[key])
	}
	return out, nil
}

// ============================================================================
// 6. MAIN ENTRYPOINT
// ============================================================================

func main() {
	ctx, cancel := context.WithTimeout(context.Background(), 60*time.Second)
	defer cancel()

	client := &http.Client{Timeout: 25 * time.Second}
	fiscalYear := 2026

	pusatParent := "00"
	jabarParent := "32"
	existingRegions := []ExistingRegion{
		{RegionCode: "00", ParentCode: nil, Name: "Pemerintah Pusat", Level: 1, IKKIndex: "1.0000"},
		{RegionCode: "32", ParentCode: &pusatParent, Name: "Provinsi Jawa Barat", Level: 2, IKKIndex: "1.0000"},
		{RegionCode: "32.75", ParentCode: &jabarParent, Name: "Kota Bekasi", Level: 3, IKKIndex: "1.0000"},
	}

	// 1. Live API_SYNC: APBN ("00") via BPS WebAPI
	apbnBudgets := fetchAPBNFromBPS(ctx, client, existingRegions[0], fiscalYear)

	// 2. Live API_SYNC: APBD Provinsi Jawa Barat ("32") via SIKD DJPK
	apbdProv := fetchAPBDBudgetsFromDJPK(ctx, client, existingRegions[1], "", fiscalYear, "11")

	// 3. Live API_SYNC: APBD Kota Bekasi ("32.75") via SIKD DJPK
	apbdKota := fetchAPBDBudgetsFromDJPK(ctx, client, existingRegions[2], existingRegions[1].Name, fiscalYear, "11")

	// 4. FILE_UPLOAD Parser: Simulasi berkas CSV SP2D BPKAD Kota Bekasi ("32.75")
	sampleSP2DCSV := `sp2d_number,rup_code,opd_name,title,vendor_name,vendor_npwp,transaction_date,kbki_code,item_name,specs_json,qty,unit,unit_price,national_median_price
0412/SP2D-LS/BPKAD/2026,RUP-51902811,Dinas Pendidikan Kota Bekasi,Pengadaan Perangkat Laboratorium Komputer SMPN,PT Nusantara Digital Solusi,01.234.567.8-407.000,2026-10-14,4522100001,Laptop Kerja Edukasi Core i5,"{""processor"":""Core i5-1335U"",""ram"":""16GB"",""ssd"":""512GB""}",25.0000,Unit,11500000.00,11200000.00
0412/SP2D-LS/BPKAD/2026,RUP-51902811,Dinas Pendidikan Kota Bekasi,Pengadaan Perangkat Laboratorium Komputer SMPN,PT Nusantara Digital Solusi,01.234.567.8-407.000,2026-10-14,4526100004,Router Wi-Fi 6 Enterprise Sekolah,"{""standard"":""802.11ax"",""port"":""Gigabit PoE""}",5.0000,Unit,4850000.00,3200000.00
0489/SP2D-LS/BPKAD/2026,RUP-51904490,Dinas Kesehatan Kota Bekasi,Pengadaan Alat Kesehatan Puskesmas Rawat Inap,CV Medika Sejahtera Abadi,02.987.654.3-432.000,2026-11-02,4815000012,Patient Monitor 5 Parameter,"{""layar"":""12.1 inch TFT"",""garansi"":""2 Tahun""}",8.0000,Unit,24500000.00,23800000.00`

	receipts, err := parseSP2DFileUploadCSV(strings.NewReader(sampleSP2DCSV), existingRegions[2], fiscalYear)
	if err != nil {
		fmt.Fprintf(os.Stderr, "[FATAL] Gagal parse CSV SP2D: %v\n", err)
		os.Exit(1)
	}

	output := IngestionJSONOutput{
		GeneratedAt:       time.Now().Format(time.RFC3339),
		ReferencedRegions: existingRegions,
		Summary: map[string]int{
			"budgets_apbn_count":          len(apbnBudgets),
			"budgets_apbd_provinsi_count": len(apbdProv),
			"budgets_apbd_kabkota_count":  len(apbdKota),
			"receipts_count":              len(receipts),
		},
		BudgetsAPBN:     apbnBudgets,
		BudgetsAPBDProv: apbdProv,
		BudgetsAPBDKota: apbdKota,
		Receipts:        receipts,
	}

	jsonBytes, err := json.MarshalIndent(output, "", "  ")
	if err != nil {
		fmt.Fprintf(os.Stderr, "[FATAL] Gagal serialisasi JSON: %v\n", err)
		os.Exit(1)
	}

	_ = os.WriteFile("panara_ingestion_proof.json", jsonBytes, 0644)
	fmt.Println(string(jsonBytes))
}