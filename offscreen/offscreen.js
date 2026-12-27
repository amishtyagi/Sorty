chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (message?.to !== "offscreen") return false;
  try {
    respond({ reading: SortyReader.read({ html: message.html, url: message.url, selector: message.selector }) });
  } catch (error) {
    respond({ error: String(error?.message || error) });
  }
  return false;
});
