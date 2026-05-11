import crypto from "crypto";

const secret = "your_webhook_secret";
const payload = JSON.stringify({ action: "test" });

const signature = "sha256=" + crypto.createHmac("sha256", secret).update(payload).digest("hex");

console.log("Payload:", payload);
console.log("Signature:", signature);

fetch("http://localhost:8000/webhook/github", {
  method: "POST",
  headers: {
    "Content-Type": "application/json",
    "x-hub-signature-256": signature,
    "x-github-event": "ping"
  },
  body: payload
}).then(async res => {
  console.log("Status:", res.status);
  console.log("Body:", await res.text());
});
