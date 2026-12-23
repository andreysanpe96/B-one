// Si al abrir la tienda falta el archivo de estilos o el del programa (pasa unos segundos al publicar una versión),
// recarga sola, hasta 5 veces por minuto. Va aparte y con nombre fijo para que siempre exista.
addEventListener("error", function (e) {
  var t = e.target;
  if (!t || !((t.tagName === "LINK" && t.rel === "stylesheet") || t.tagName === "SCRIPT")) return;
  try {
    var now = Date.now();
    var tries = JSON.parse(sessionStorage.getItem("bone-arranque") || "[]").filter(function (x) { return now - x < 60000; });
    if (tries.length >= 5) return;
    sessionStorage.setItem("bone-arranque", JSON.stringify(tries.concat(now)));
    setTimeout(function () { location.reload(); }, 1500);
  } catch (err) { /* sin almacenamiento no se arriesga a recargar sin fin */ }
}, true);
