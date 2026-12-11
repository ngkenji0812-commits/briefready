// Tiny static server for trying BriefReady locally:  node tools/serve.js  ->  http://localhost:8765
"use strict";
var http = require("http"), fs = require("fs"), path = require("path");
var root = path.join(__dirname, "..", "docs");
var port = Number(process.env.PORT) || 8765;
var types = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".webmanifest": "application/manifest+json" };
http.createServer(function (req, res) {
  var p = decodeURIComponent(req.url.split("?")[0]);
  if (p === "/") p = "/index.html";
  var file = path.normalize(path.join(root, p));
  if (file.indexOf(root) !== 0) { res.writeHead(403); return res.end(); }
  fs.readFile(file, function (err, data) {
    if (err) { res.writeHead(404); return res.end("Not found"); }
    res.writeHead(200, { "Content-Type": types[path.extname(file)] || "application/octet-stream", "Cache-Control": "no-store" });
    res.end(data);
  });
}).listen(port, "127.0.0.1", function () { console.log("BriefReady on http://localhost:" + port); });
