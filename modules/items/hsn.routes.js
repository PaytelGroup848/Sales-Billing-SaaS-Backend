// modules/items/hsn.routes.js
const express = require("express");
const axios = require("axios");

const router = express.Router();
const cache = new Map();

const GST_URL = "https://services.gst.gov.in/commonservices/hsn/search/qsearch";

router.get("/search", async (req, res) => {
  const q = String(req.query.q || "").trim();
  if (q.length < 2) return res.json({ data: [] });

  const type = /^\d+$/.test(q) ? "byCode" : "byDesc";
  const key = `${type}:${q.toLowerCase()}`;

  if (cache.has(key)) return res.json({ data: cache.get(key) });

  try {
    const resp = await axios.get(GST_URL, {
      params: { inputText: q, selectedType: type, category: "null" },
      timeout: 10000,
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
        Accept: "application/json, text/plain, */*",
        "Accept-Language": "en-US,en;q=0.9",
        Referer: "https://services.gst.gov.in/services/searchhsnsac",
        Origin: "https://services.gst.gov.in",
      },
      validateStatus: () => true,
    });

    console.log("[HSN] query:", q, "| type:", type);
    console.log(
      "[HSN] GST status:",
      resp.status,
      "| content-type:",
      resp.headers["content-type"],
    );
    console.log(
      "[HSN] GST body:",
      typeof resp.data === "string"
        ? resp.data.slice(0, 300)
        : JSON.stringify(resp.data).slice(0, 300),
    );

    if (resp.status !== 200) {
      return res.status(502).json({
        data: [],
        message: `GST service returned status ${resp.status}`,
      });
    }

    const list = Array.isArray(resp.data?.data) ? resp.data.data : [];

    if (list.length) cache.set(key, list);

    return res.json({ data: list });
  } catch (err) {
    console.error("[HSN] error:", err.code || err.message);
    return res
      .status(502)
      .json({ data: [], message: "HSN service unavailable" });
  }
});

module.exports = router;
