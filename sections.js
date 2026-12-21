// mdBook folds chapters, but renders each part title as a sibling of its chapters.
(() => {
  const toc = document.querySelector("mdbook-sidebar-scrollbox > .chapter");
  if (!toc) return;

  const parts = toc.querySelectorAll(":scope > .part-title");
  const active = toc.querySelector("a.active");
  const atIntroduction = !active?.querySelector("strong");
  for (const [i, title] of parts.entries()) {
    const chapters = document.createElement("ol");
    chapters.className = "part-chapters";
    while (title.nextElementSibling?.classList.contains("chapter-item")) {
      chapters.append(title.nextElementSibling);
    }
    if (!chapters.querySelector("a")) continue;

    const part = document.createElement("details");
    const summary = document.createElement("summary");
    summary.textContent = title.textContent;
    part.append(summary, chapters);
    title.replaceChildren(part);

    const key = "ankurah.part." + summary.textContent;
    let preferred = null;
    try { preferred = sessionStorage.getItem(key); } catch {}
    const here = chapters.contains(active);
    part.open = here || (preferred === null ? atIntroduction && i < 2 : preferred === "open");
    if (here) part.className = "current-part";

    // Only remember a reader's choice. Visiting a chapter can also open its part.
    summary.addEventListener("click", () => {
      try { sessionStorage.setItem(key, part.open ? "closed" : "open"); } catch {}
    });
  }

  // mdBook positioned the current link before the other sections collapsed.
  active?.scrollIntoView({ block: "nearest" });
})();
