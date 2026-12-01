'use strict';
(() => {
  const activeExports = new Set();
  function csvCell(value) {
    let text = String(value ?? '');
    // Treat device names and diagnostic text as data when opened in a spreadsheet.
    if (/^[\t\r\n]|^\s*[=+@\-＝＋＠－]/u.test(text)) text = "'" + text;
    return '"' + text.replaceAll('"', '""') + '"';
  }

  function serialize(headers, rows) {
    return '\uFEFF' + [headers, ...rows].map(row => row.map(csvCell).join(';')).join('\r\n') + '\r\n';
  }

  function prepare(headers, rows) {
    const text = serialize(headers, rows);
    const filename = 'shelly-zepra-verbindungen-' + new Date().toISOString().slice(0, 19).replaceAll(':', '-') + '.csv';
    let url;
    // Keep the text available even when a browser/WebView cannot create downloads.
    try {
      // Firefox can retain File.name when a Blob URL is opened in a new tab.
      const content = typeof File === 'function' ? new File([text],filename,{type: 'text/csv;charset=utf-8'}) : new Blob([text], {type: 'text/csv;charset=utf-8'});
      url = URL.createObjectURL(content);
    } catch {}
    // Some Firefox installations suppress the download attribute in the host frame,
    // while a normal new-tab navigation (also available from the context menu) works.
    const navigation = typeof navigator === 'object' && /Firefox\//.test(navigator.userAgent || '');
    let disposed = false;
    const result = {text, filename, url, navigation, dispose() {
      if (disposed) return;
      disposed = true;
      activeExports.delete(result);
      if (url) URL.revokeObjectURL(url);
    }};
    if (url) activeExports.add(result);
    return result;
  }

  if (typeof module === 'object' && module.exports) module.exports = {serialize, prepare};
  else {
    window.ZepraMonitorExport = {prepare};
    window.addEventListener('pagehide', () => {
      for (const result of activeExports) result.dispose();
    });
  }
})();
