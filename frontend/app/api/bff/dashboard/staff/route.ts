import type { NextRequest, NextResponse } from "next/server";
import { composeStaffDashboard } from "@/lib/bff/dashboard-composer";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest): Promise<NextResponse> {
  return composeStaffDashboard(request);
}
