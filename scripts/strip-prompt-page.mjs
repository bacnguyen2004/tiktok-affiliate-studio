import { readFileSync, writeFileSync } from "node:fs";

const path = "src/sidepanel.html";
let html = readFileSync(path, "utf8");
const start = html.indexOf("      <!-- PROMPT -->");
const advancedStart = html.indexOf("        <details class=\"card frame-fold\" id=\"advanced-settings\">");
const sectionEnd = html.indexOf("      </section>", advancedStart);
if (start < 0 || advancedStart < 0 || sectionEnd < 0) {
  throw new Error(`markers ${start} ${advancedStart} ${sectionEnd}`);
}
const advanced = html.slice(advancedStart, sectionEnd);
html = html.slice(0, start) + html.slice(sectionEnd + "      </section>".length);
const video = html.indexOf("      <section class=\"tab-panel\" id=\"panel-video\">");
if (video < 0) throw new Error("video panel missing");
const insertAt = html.indexOf("\n", video) + 1;
html = html.slice(0, insertAt) + advanced + "\n" + html.slice(insertAt);
html = html.replace("      <li class=\"pipe\" data-step=\"prompt\"><span>3</span>Prompt</li>\n", "");
html = html.replace("<li class=\"pipe\" data-step=\"grok\"><span>4</span>Grok</li>", "<li class=\"pipe\" data-step=\"grok\"><span>3</span>Grok</li>");
html = html.replace("      <button type=\"button\" class=\"tab\" data-tab=\"prompt\">Prompt</button>\n", "");
html = html.replace("            <button type=\"button\" class=\"btn primary\" id=\"btn-goto-prompt\">Tạo prompt →</button>\n", "");
html = html.replace("            <li>Prompt</li>\n", "");
html = html.replace("Caption đăng TikTok vẫn ở tab Prompt.", "Caption đăng TikTok sẽ làm lại cùng trang prompt.");
if (html.includes("id=\"panel-prompt\"") || html.includes("data-tab=\"prompt\"") || html.includes("btn-generate-pack")) {
  throw new Error("prompt page still present");
}
if (!html.includes("id=\"advanced-settings\"") || !html.includes("id=\"panel-video\"")) {
  throw new Error("settings or video missing");
}
writeFileSync(path, html);
console.log("prompt page removed");
