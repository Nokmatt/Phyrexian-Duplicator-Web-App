import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { test, expect } from "./fixtures";

// Synthetic microbenchmark: compare the same UI and deck with virtualisation on/off.
// Run explicitly: $env:BENCH_SCROLL="1"; pnpm --dir frontend exec playwright test tests/scrollperf.spec.ts --workers 1
const pixel = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9ZQmcAAAAASUVORK5CYII=", "base64");
test.skip(process.env.BENCH_SCROLL !== "1", "Microbenchmark explicite uniquement");
// An explicit local directory enables the same offline traversal with actual
// generated 300 x 420 thumbnails, without committing artwork or contacting a CDN.
const dir = process.env.BENCH_THUMBNAILS;
const thumbs = dir ? readdirSync(dir).filter(name => /^[a-f0-9]{64}\.png$/.test(name))
  .slice(0, 250).map(name => readFileSync(join(dir, name))) : [pixel];
if (!thumbs.length) throw new Error("Aucune miniature de référence");

for (const count of [25, 100, 250]) for (const mode of ["Grille", "Liste"]) for (const virtual of [false, true]) {
  test(`${count} ${mode} virtual=${virtual}`, async ({page}) => {
    await page.setViewportSize({width: 1440, height: 900});
    if (!virtual) await page.addInitScript(() => { delete (window as unknown as {IntersectionObserver?: unknown}).IntersectionObserver; });
    const entries = Array.from({length: count}, (_, i) => {
      const image = {asset_id: `img-${i}`, dpi: 300, width_px: 750, height_px: 1050, face_index: 0};
      const card = {id:`id-${i}`, name:`Carte ${i}`, lang:"fr", set_name:"Test", type_line:"Creature"};
      return {index:i, name:card.name, board:"mainboard", quantity:1, candidates:[card], selected:card, selected_images:[image], copy_selections:[{printing_id:card.id,face_mode:"both"}], images_by_printing:{[card.id]:[image]}};
    });
    await page.route("**/api/preparations", r=>r.fulfill({status:202,json:{job_id:"bench"}}));
    await page.route("**/api/preparations/bench/images/**", r=>r.fulfill({status:200,contentType:"image/png",body:thumbs[Number(r.request().url().match(/img(\d+)/)?.[1] ?? 0) % thumbs.length]}));
    await page.route("**/api/preparations/bench", r=>r.fulfill({json:{job_id:"bench",status:"complete",stage:"Terminé",completed:count,total:count,entries,problems:[],cancellation_requested:false}}));
    await page.goto("/"); await page.getByLabel("Decklist", {exact:true}).fill("Forest");
    const start = Date.now();
    await page.getByRole("button", {name:/Préparer les visuels/}).click();
    await expect(page.getByText("Préparation terminée.")).toBeVisible();
    const first = page.locator(".deck-card-image img").first();
    await first.scrollIntoViewIfNeeded();
    await first.evaluate(img => (img as HTMLImageElement).decode());
    const firstImageMs = Date.now() - start;
    if(mode === "Liste") await page.getByRole("button",{name:"Liste",exact:true}).click();
    await expect(page.locator(".deck-card").first()).toBeVisible();
    await page.waitForTimeout(500);
    const browser = page.context().browser()?.version();
    const result = await page.evaluate(async () => {
      window.scrollTo(0, 0);
      await new Promise<void>(resolve => setTimeout(resolve,200));
      let peakCards = document.querySelectorAll(".deck-card").length;
      let peakElements = document.querySelectorAll("*").length;
      let scrollDistance = 0, direction = 1;
      // Compact lists can be shorter than 1,000px of travel. Reverse at the
      // edges and count actual movement, keeping the same 120-frame workload.
      const step = Math.max(12, Math.min(80, Math.floor((document.documentElement.scrollHeight - window.innerHeight) / 120)));
      const intervals: number[] = [];
      let previous = 0; let lastPosition = window.scrollY; let backwardJumps = 0; let biggestBackwardJump = 0;
      const samples = await new Promise<number[]>(resolve => {
        let n=0;
        function frame(now: number) {
          if(previous) { intervals.push(now - previous); const displacement = direction * (window.scrollY - lastPosition); scrollDistance += Math.max(0, displacement); if (displacement < -2) { backwardJumps++; biggestBackwardJump = Math.max(biggestBackwardJump, -displacement); } }
          previous=now;
          lastPosition = window.scrollY;
          if (direction > 0 && lastPosition + step >= document.documentElement.scrollHeight - window.innerHeight) direction = -1;
          else if (direction < 0 && lastPosition <= step) direction = 1;
          window.scrollBy(0, direction * step);
          peakCards = Math.max(peakCards, document.querySelectorAll(".deck-card").length);
          peakElements = Math.max(peakElements, document.querySelectorAll("*").length);
          if(++n < 120) requestAnimationFrame(frame); else resolve(intervals);
        }
        requestAnimationFrame(frame);
      });
      samples.sort((a,b) => a-b);
      return {median: samples[Math.floor(samples.length*0.5)],p95:samples[Math.floor(samples.length*0.95)],max:samples[samples.length-1],peakCards,peakElements,backwardJumps,biggestBackwardJump,scrollDistance, heapBytes:(performance as Performance & {memory?: {usedJSHeapSize:number}}).memory?.usedJSHeapSize ?? null};
    });
    expect(result.scrollDistance).toBeGreaterThan(1000);
    const searchStart = Date.now();
    await page.getByLabel("Rechercher une carte").fill(`Carte ${count - 1}`);
    await expect(page.locator(".deck-card")).toHaveCount(1);
    const choice = page.getByRole("button", { name: `Choisir l’édition de Carte ${count - 1}`, exact: true });
    await expect(choice).toBeVisible();
    const searchMs = Date.now() - searchStart;
    const editionStart = Date.now();
    await choice.click();
    await expect(page.getByRole("dialog")).toBeVisible();
    const editionMs = Date.now() - editionStart;
    console.log(JSON.stringify({browser,count,mode,virtual,thumbnails:thumbs.length,firstImageMs,searchMs,editionMs,...result}));
  });
}
