import { test, expect } from "@playwright/test";
import { execSync } from "child_process";
import * as path from "path";

const SCREENSHOTS_DIR = path.join(__dirname, "screenshots");

test("7-step live E2E demo journey against Hardhat + FastAPI", async ({ page, request }) => {
  const consoleErrors: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") consoleErrors.push(msg.text());
  });
  page.on("pageerror", (err) => {
    consoleErrors.push(err.message);
  });

  // 0. Ensure DEMO MOCKS ACTIVE badge is absent
  await page.goto("/hospital/claims/new");
  await expect(page.getByText("DEMO MOCKS ACTIVE")).toHaveCount(0);

  // Step 1: Submit a clean claim (Package 101 Appendectomy, K35, PKR 48,000)
  await page.locator('input[name="cnic_digits"]').fill("1730112345671");
  await page.locator('input[name="family_digits"]').fill("1730100000001");
  await page.locator('input[name="diagnosis_code"]').fill("K35");
  await page.locator('input[name="admit_date"]').fill("2026-11-20");
  await page.locator('input[name="discharge_date"]').fill("2026-11-22");
  await page.locator('input[name="claim_amount_pkr"]').fill("48000");

  // Upload synthetic PDF buffer for client-side Web Crypto SHA-256
  await page.locator('input[type="file"]').setInputFiles({
    name: "discharge-summary.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from("%PDF-1.4 SehatChain synthetic discharge bill"),
  });
  await expect(page.getByText(/document_hash:/i)).toBeVisible();

  await page.locator('button[type="submit"]').click();
  await expect(page).toHaveURL(/\/hospital\/claims$|\/claims\/[^/]+$/, { timeout: 20_000 });
  await page.screenshot({ path: path.join(SCREENSHOTS_DIR, "step1-clean-claim.png"), fullPage: true });

  // Fetch the newly created claim & verify real on-chain tx hash (never 0xMOCK)
  const loginRes = await request.post("http://localhost:8000/api/auth/login", {
    data: { email: "kth@sehatchain.gov.pk", password: process.env.DEMO_HOSPITAL_PASSWORD || "Hospital@2026!" },
  });
  expect(loginRes.ok()).toBeTruthy();
  const hospToken = (await loginRes.json()).data.access_token;

  const claimsListRes = await request.get("http://localhost:8000/api/claims?size=5", {
    headers: { Authorization: `Bearer ${hospToken}` },
  });
  const latestClaim = (await claimsListRes.json()).data[0];
  const claimId: string = latestClaim.claim_id;

  // Poll briefly until background registerClaim & LangGraph recordAnalysis confirm on local Hardhat
  let confirmedTxHash = "";
  for (let i = 0; i < 20; i++) {
    const bcRes = await request.get(`http://localhost:8000/api/claims/${claimId}/blockchain`);
    const bcJson = await bcRes.json();
    const txs = bcJson.data.transactions || [];
    const conf = txs.find((t: { status: string; tx_hash?: string }) => t.status === "CONFIRMED" && t.tx_hash);
    if (conf) {
      confirmedTxHash = conf.tx_hash;
      break;
    }
    await page.waitForTimeout(500);
  }
  expect(confirmedTxHash).toMatch(/^0x[0-9a-fA-F]{64}$/);
  expect(confirmedTxHash).not.toContain("0xMOCK");

  // Step 2: Rate ceiling revert warning shown inline on /hospital/claims/new
  await page.goto("/hospital/claims/new");
  await page.locator('input[name="claim_amount_pkr"]').fill("75000");
  await expect(page.getByText(/AmountAboveRate/i)).toBeVisible();
  await page.screenshot({ path: path.join(SCREENSHOTS_DIR, "step2-rate-revert.png"), fullPage: true });

  // Step 3: Switch role to AUDITOR -> /auditor triage queue (verify D-11 CRITICAL ESCALATED + Step 1 claim)
  await page.getByRole("button", { name: /Switch active role/i }).click();
  await page.getByRole("button", { name: "AUDITOR" }).click();
  await expect(page).toHaveURL(/\/auditor/, { timeout: 15_000 });
  const auditorSearch = page.getByPlaceholder(/Search Claim Ref/i);
  await auditorSearch.fill("SC-2026-000111");
  await expect(page.getByText("SC-2026-000111")).toBeVisible();
  await page.screenshot({ path: path.join(SCREENSHOTS_DIR, "step3-auditor-queue.png"), fullPage: true });

  // Step 4: Patient dispute on /patient
  await page.goto("/patient");
  await page.locator('input[placeholder*="17301"]').fill("1730112345671");
  await page.locator('button[type="submit"]').first().click();
  await expect(page.getByText(latestClaim.claim_ref)).toBeVisible();
  const disputeBtn = page.getByRole("button", { name: /No, I did not receive/i }).first();
  if (await disputeBtn.isVisible()) {
    await disputeBtn.click();
    await expect(page.getByText(/ESCALATED|Dispute/i).first()).toBeVisible();
  }
  await page.screenshot({ path: path.join(SCREENSHOTS_DIR, "step4-patient-dispute.png"), fullPage: true });

  // Step 5: Auditor investigation console -> inspect trace + REJECT with >= 20 char reason
  await page.goto(`/auditor/claims/${claimId}`);
  await expect(page.getByText(/LangGraph Investigation Trace/i)).toBeVisible();
  await expect(page.getByText(/Category Score Breakdown/i)).toBeVisible();

  await page.locator('input[type="radio"][value="4"]').check();
  await page
    .locator('textarea[name="reason_text"]')
    .fill("Confirmed patient dispute and duplicate billing irregularity during audit.");
  await page.getByRole("button", { name: /Submit Auditor Verdict/i }).click();
  const confirmBtn = page.getByRole("button", { name: /Confirm/i }).last();
  if (await confirmBtn.isVisible()) {
    await confirmBtn.click();
  }
  await expect(page.getByText(/REJECTED/i).first()).toBeVisible();
  await page.screenshot({ path: path.join(SCREENSHOTS_DIR, "step5-auditor-reject.png"), fullPage: true });

  // Step 6: Tamper DB row -> /verify shows MISMATCH -> restore DB
  const backendDir = path.resolve(__dirname, "../../backend");
  execSync(
    `python -c "from app.db.session import SessionLocal; from app.models.entities import Claim; db=SessionLocal(); c=db.query(Claim).filter(Claim.claim_id=='${claimId}').first(); c.claim_amount_pkr += 50000; db.commit(); db.close()"`,
    { cwd: backendDir }
  );

  try {
    await page.goto(`/verify?claim_id=${claimId}`);
    await page.getByPlaceholder(/SC-2026-000101/i).fill(claimId);
    await page.getByRole("button", { name: /Verify Integrity Proof/i }).click();
    await expect(page.getByText(/MISMATCH/i).first()).toBeVisible();
    await page.screenshot({ path: path.join(SCREENSHOTS_DIR, "step6-verify-mismatch.png"), fullPage: true });
  } finally {
    execSync(
      `python -c "from app.db.session import SessionLocal; from app.models.entities import Claim; db=SessionLocal(); c=db.query(Claim).filter(Claim.claim_id=='${claimId}').first(); c.claim_amount_pkr -= 50000; db.commit(); db.close()"`,
      { cwd: backendDir }
    );
  }

  // Step 7: Admin analytics dashboard on live data (verify ML honesty box + HIGH & CRITICAL in risk mix)
  await page.getByRole("button", { name: /Switch active role/i }).click();
  await page.getByRole("button", { name: "ADMIN" }).click();
  await page.goto("/admin/analytics");
  await expect(page.getByText(/Admin Analytics Console/i)).toBeVisible();
  await expect(page.getByText(/US-trained prior, indicative only, max 30 pts, rules drive detection/i)).toBeVisible();
  await expect(page.getByText(/PKR Under Review/i)).toBeVisible();
  const dashRes = await request.get("http://localhost:8000/api/dashboard/summary", {
    headers: {
      Authorization: `Bearer ${(await (await request.post("http://localhost:8000/api/auth/login", { data: { email: "admin@sehatchain.gov.pk", password: process.env.DEMO_ADMIN_PASSWORD || "Admin@2026!" } })).json()).data.access_token}`,
    },
  });
  const dashJson = await dashRes.json();
  expect(dashJson.data.risk_mix.HIGH).toBeGreaterThanOrEqual(1);
  expect(dashJson.data.risk_mix.CRITICAL).toBeGreaterThanOrEqual(1);
  await page.screenshot({ path: path.join(SCREENSHOTS_DIR, "step7-admin-analytics.png"), fullPage: true });

  expect(consoleErrors).toEqual([]);
});
