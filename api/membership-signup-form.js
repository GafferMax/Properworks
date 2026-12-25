import { handleFormPost } from "../src/server-app.mjs";

export const config = {
  api: {
    bodyParser: false,
  },
};

export default async function handler(req, res) {
  if ((req.method || "GET").toUpperCase() !== "POST") {
    res.writeHead(405, { "Content-Type": "application/json; charset=utf-8" });
    res.end(JSON.stringify({ message: "Method Not Allowed" }));
    return;
  }
  await handleFormPost(req, res, "/api/membership-signup-form");
}
