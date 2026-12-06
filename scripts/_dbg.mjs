import { chromium } from "@playwright/test"
const b = await chromium.launch()
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: "ru-RU" })
const p = await ctx.newPage()
const errs = []
p.on("pageerror", e => errs.push("PAGEERROR " + e.message))
p.on("console", m => { if (m.type() === "error") errs.push("CONSOLE " + m.text()) })
await p.goto("http://127.0.0.1:5179/#/settings", { waitUntil: "networkidle" })
await p.waitForTimeout(1200)
console.log("TEXT:", (await p.locator("body").innerText()).slice(0, 500))
console.log("BTNS:", JSON.stringify(await p.locator("button").allInnerTexts()))
console.log("ERRS:", JSON.stringify(errs))
await b.close()
