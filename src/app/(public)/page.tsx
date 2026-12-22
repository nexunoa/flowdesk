import { redirect } from "next/navigation";
import { AboutPage } from "@/components/about/about-page";
import { getCurrentUser } from "@/lib/auth";
import { serverEnv } from "@/lib/env";

export default async function Home() {
  const user = await getCurrentUser();
  // お客さま用では紹介ページを出さず、そのまま使い始められるようにする
  if (!serverEnv.demoEnabled) redirect(user ? "/dashboard" : "/login");
  return <AboutPage loggedIn={!!user} />;
}
