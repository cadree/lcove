import React, { Suspense, lazy } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Route, Routes } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import "@fontsource/cinzel/latin-800.css";
import "@fontsource/dm-mono/latin-400.css";
import "@fontsource/fraunces/latin-700.css";
import "@fontsource/archivo/latin-400.css";
import "@fontsource/archivo/latin-700.css";
import "@fontsource/archivo/latin-800.css";
import "@/index.css";
import { TooltipProvider } from "@/components/ui/tooltip";
import { ThemeProvider } from "@/components/theme/ThemeProvider";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { AuthProvider } from "@/contexts/AuthContext";
import { CardsScreen } from "./cards";
import { PresenceProvider } from "@/hooks/usePresence";
import { CreateFlowProvider } from "@/components/create/CreateFlowContext";

localStorage.setItem("ether-shot-user", "1");
const ProfileMusic = lazy(() => import("@/pages/ProfileMusic"));
const ListeningParty = lazy(() => import("@/pages/ListeningParty").catch(() => ({ default: () => <p>no party page in this build</p> })));
const client = new QueryClient({ defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false } } });

createRoot(document.getElementById("root")!).render(
  <QueryClientProvider client={client}>
    <TooltipProvider>
      <BrowserRouter>
        <ThemeProvider>
          <AuthProvider>
            <PresenceProvider>
            <CreateFlowProvider>
            <Suspense fallback={null}>
              <Routes>
                <Route path="/profile/:userId/music" element={<ProfileMusic />} />
                <Route path="/party/:partyId" element={<ListeningParty />} />
                <Route path="/chat-cards" element={<CardsScreen />} />
              </Routes>
            </Suspense>
            </CreateFlowProvider>
            </PresenceProvider>
            <Sonner />
          </AuthProvider>
        </ThemeProvider>
      </BrowserRouter>
    </TooltipProvider>
  </QueryClientProvider>,
);
