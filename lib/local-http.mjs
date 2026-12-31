// POST JSON to the local Shelf Dost server without the 5-minute limit of fetch().
// A slow model answer plus one retry can take longer than that.
import http from "node:http";

export function postLocalJson(url, body, timeoutMs = 11 * 60 * 1000) {
  const payload = typeof body === "string" ? body : JSON.stringify(body);
  return new Promise((resolve, reject) => {
    const req = http.request(url, { method: "POST", headers: { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(payload) } }, (res) => {
      const chunks = [];
      res.on("data", (c) => chunks.push(c));
      res.on("end", () => { clearTimeout(timer); resolve({ status: res.statusCode, text: Buffer.concat(chunks).toString("utf8") }); });
      res.on("error", (e) => { clearTimeout(timer); reject(e); });
    });
    const timer = setTimeout(() => req.destroy(new Error("The local Shelf Dost server did not answer in time")), timeoutMs);
    req.on("error", (e) => { clearTimeout(timer); reject(e); });
    req.end(payload);
  });
}
