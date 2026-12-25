import { randomUUID } from "node:crypto";
import JSZip from "jszip";
import { escapeXml } from "./content";

export type EpubFile = { name: string; data: Buffer };

export type EpubInput = {
  title: string;
  series: string;
  volume: string;
  author: string;
  cover?: EpubFile;
  chapters: { title: string; body: string }[];
  images: EpubFile[];
};

const MEDIA_TYPES: Record<string, string> = {
  jpg: "image/jpeg",
  png: "image/png",
  gif: "image/gif",
  webp: "image/webp",
};

const mediaType = (name: string) => MEDIA_TYPES[name.split(".").pop()!]!;

const CSS = `body { margin: 0; padding: 0; }
p { margin: 0; text-indent: 1.5em; text-align: left; }
h2, h3 { text-align: center; text-indent: 0; margin: 2em 0 1em; }
h2 { page-break-before: always; }
h2 + p, h3 + p, .sep + p, figure + p { text-indent: 0; }
.sep { text-align: center; text-indent: 0; margin: 1em 0; }
figure { margin: 1em 0; text-align: center; }
img { max-width: 100%; height: auto; }
.cover { margin: 0; text-align: center; }
.cover img { max-height: 100%; }
`;

function page(title: string, body: string) {
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" xml:lang="ru" lang="ru">
<head>
<meta charset="UTF-8"/>
<title>${escapeXml(title)}</title>
<link rel="stylesheet" type="text/css" href="style.css"/>
</head>
<body>
${body}
</body>
</html>
`;
}

export async function buildEpub(input: EpubInput): Promise<Buffer> {
  const id = `urn:uuid:${randomUUID()}`;
  const title = escapeXml(input.title);
  const chapters = input.chapters.map((chapter, i) => ({
    ...chapter,
    id: `ch${String(i + 1).padStart(4, "0")}`,
  }));

  const zip = new JSZip();
  zip.file("mimetype", "application/epub+zip", { compression: "STORE" });
  zip.file(
    "META-INF/container.xml",
    `<?xml version="1.0" encoding="UTF-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
<rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles>
</container>
`,
  );

  const book = zip.folder("OEBPS")!;
  book.file("style.css", CSS);

  const manifest = [
    '<item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>',
    '<item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/>',
    '<item id="css" href="style.css" media-type="text/css"/>',
  ];
  const spine: string[] = [];

  if (input.cover) {
    book.file(input.cover.name, input.cover.data);
    book.file(
      "cover.xhtml",
      page(
        input.title,
        `<div class="cover"><img src="${input.cover.name}" alt=""/></div>`,
      ),
    );
    manifest.push(
      `<item id="cover-image" href="${input.cover.name}" media-type="${mediaType(input.cover.name)}" properties="cover-image"/>`,
      '<item id="cover" href="cover.xhtml" media-type="application/xhtml+xml"/>',
    );
    spine.push('<itemref idref="cover"/>');
  }

  for (const chapter of chapters) {
    book.file(
      `${chapter.id}.xhtml`,
      page(
        chapter.title,
        `<h2>${escapeXml(chapter.title)}</h2>\n${chapter.body}`,
      ),
    );
    manifest.push(
      `<item id="${chapter.id}" href="${chapter.id}.xhtml" media-type="application/xhtml+xml"/>`,
    );
    spine.push(`<itemref idref="${chapter.id}"/>`);
  }

  input.images.forEach((image, i) => {
    book.file(image.name, image.data);
    manifest.push(
      `<item id="img${i}" href="${image.name}" media-type="${mediaType(image.name)}"/>`,
    );
  });

  book.file(
    "nav.xhtml",
    page(
      input.title,
      `<nav epub:type="toc"><h1>Оглавление</h1><ol>
${chapters.map((c) => `<li><a href="${c.id}.xhtml">${escapeXml(c.title)}</a></li>`).join("\n")}
</ol></nav>`,
    ),
  );

  book.file(
    "toc.ncx",
    `<?xml version="1.0" encoding="UTF-8"?>
<ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1">
<head><meta name="dtb:uid" content="${id}"/></head>
<docTitle><text>${title}</text></docTitle>
<navMap>
${chapters
  .map(
    (c, i) =>
      `<navPoint id="${c.id}" playOrder="${i + 1}"><navLabel><text>${escapeXml(c.title)}</text></navLabel><content src="${c.id}.xhtml"/></navPoint>`,
  )
  .join("\n")}
</navMap>
</ncx>
`,
  );

  book.file(
    "content.opf",
    `<?xml version="1.0" encoding="UTF-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="book-id" xml:lang="ru">
<metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
<dc:identifier id="book-id">${id}</dc:identifier>
<dc:title>${title}</dc:title>
<dc:language>ru</dc:language>
<dc:creator>${escapeXml(input.author)}</dc:creator>
<meta property="dcterms:modified">${new Date().toISOString().replace(/\.\d+Z$/, "Z")}</meta>
<meta name="calibre:series" content="${escapeXml(input.series)}"/>
<meta name="calibre:series_index" content="${escapeXml(input.volume)}"/>
${input.cover ? '<meta name="cover" content="cover-image"/>' : ""}
</metadata>
<manifest>
${manifest.join("\n")}
</manifest>
<spine toc="ncx">
${spine.join("\n")}
</spine>
</package>
`,
  );

  return zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
}
