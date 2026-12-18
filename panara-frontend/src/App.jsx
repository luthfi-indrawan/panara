import React from "react";
import { QueryClientProvider } from "@tanstack/react-query";
import { GoogleOAuthProvider } from "@react-oauth/google";
import { queryClient } from "@/lib/queryClient";
import { GOOGLE_CLIENT_ID } from "@/lib/constants";
import { AuthProvider } from "@/context/AuthContext";
import { AppRouter } from "@/routes/AppRouter";

export default function App() {
  const tree = (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <AppRouter />
      </AuthProvider>
    </QueryClientProvider>
  );

  return (
    <GoogleOAuthProvider clientId={GOOGLE_CLIENT_ID || "placeholder-client-id"}>
      {tree}
    </GoogleOAuthProvider>
  );
}
