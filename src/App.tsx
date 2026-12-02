import { QueryClient } from "@tanstack/react-query";
import { PersistQueryClientProvider } from "@tanstack/react-query-persist-client";
import { createSyncStoragePersister } from "@tanstack/query-sync-storage-persister";
import { createBrowserRouter, createRoutesFromElements, Route, RouterProvider } from "react-router-dom";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import Index from "./pages/Index.tsx";
import Login from "./pages/Login.tsx";
import { lazy, Suspense, useEffect, type ComponentType } from "react";
import { supabase } from "@/integrations/supabase/client";

const Games = lazy(() => import("./pages/Games.tsx"));
const GameMatch = lazy(() => import("./pages/GameMatch.tsx"));
const Services = lazy(() => import("./pages/Services.tsx"));
const ServiceLauncher = lazy(() => import("./pages/ServiceLauncher.tsx"));
const Buy = lazy(() => import("./pages/Buy.tsx"));
const Profile = lazy(() => import("./pages/Profile.tsx"));
const Register = lazy(() => import("./pages/Register.tsx"));
const ForgotPassword = lazy(() => import("./pages/ForgotPassword.tsx"));
const Admin = lazy(() => import("./pages/Admin.tsx"));
const CoinTrade = lazy(() => import("./pages/CoinTrade.tsx"));
const DocPlanet = lazy(() => import("./pages/DocPlanet.tsx"));
const NotFound = lazy(() => import("./pages/NotFound.tsx"));

// Each page loads its own code on first visit, so the first screen opens faster.
const PageLoading = () => <div className="flex min-h-screen items-center justify-center" role="status" aria-label="Loading"><div className="h-8 w-8 animate-spin rounded-full border-2 border-primary border-t-transparent" /></div>;
const Lazy = ({ page: Page }: { page: ComponentType }) => <Suspense fallback={<PageLoading />}><Page /></Suspense>;

const queryClient = new QueryClient({ defaultOptions: { queries: { staleTime: 60_000, gcTime: 24 * 60 * 60_000, refetchOnWindowFocus: false } } });

// Remember public, non-personal data (site settings, service list) between visits so pages open instantly.
const PERSISTED_KEYS = new Set(["app-settings", "service-catalog"]);
const persister = typeof window === "undefined" ? undefined : createSyncStoragePersister({ storage: window.localStorage, key: "twp-cache" });
const persistOptions = {
  persister,
  maxAge: 24 * 60 * 60_000,
  buster: "v1",
  dehydrateOptions: { shouldDehydrateQuery: (q: { queryKey: readonly unknown[]; state: { status: string } }) => q.state.status === "success" && PERSISTED_KEYS.has(String(q.queryKey[0])) },
};

const router = createBrowserRouter(
  createRoutesFromElements(
    <>
      <Route path="/login" element={<Login />} />
      <Route path="/register" element={<Lazy page={Register} />} />
      <Route path="/forgot-password" element={<Lazy page={ForgotPassword} />} />
      <Route path="/" element={<Index />} />
      <Route path="/games" element={<Lazy page={Games} />} />
      <Route path="/games/match/:id" element={<Lazy page={GameMatch} />} />
      <Route path="/games/:game" element={<Lazy page={Games} />} />
      <Route path="/trade" element={<Lazy page={CoinTrade} />} />
      <Route path="/docplanet" element={<Lazy page={DocPlanet} />} />
      <Route path="/services" element={<Lazy page={Services} />} />
      <Route path="/s/:slug" element={<Lazy page={ServiceLauncher} />} />
      <Route path="/buy" element={<Lazy page={Buy} />} />
      <Route path="/profile" element={<Lazy page={Profile} />} />
      <Route path="/admin" element={<Lazy page={Admin} />} />
      <Route path="*" element={<Lazy page={NotFound} />} />
    </>,
  ),
);

const App = () => {
  useEffect(() => {
    // Warm up the most visited pages in the background after the first screen shows.
    const warm = () => { void import("./pages/Games.tsx"); void import("./pages/Services.tsx"); void import("./pages/Buy.tsx"); void import("./pages/Profile.tsx"); };
    const t = window.setTimeout(warm, 1500);
    return () => window.clearTimeout(t);
  }, []);
  useEffect(() => {
    let account: string | null = null;
    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      const next = session?.user.id ?? null;
      if (next !== account) {
        queryClient.removeQueries({ predicate: query => !PERSISTED_KEYS.has(String(query.queryKey[0])) });
        account = next;
      }
    });
    return () => data.subscription.unsubscribe();
  }, []);
  return (
  <PersistQueryClientProvider client={queryClient} persistOptions={persistOptions}>
    <TooltipProvider>
      <Toaster />
      <Sonner position="top-center" richColors />
      <RouterProvider router={router} />
    </TooltipProvider>
  </PersistQueryClientProvider>
  );
};

export default App;
