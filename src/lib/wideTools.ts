/** Tools whose tables, editors or pages use the whole width of a very wide window. */
export const WIDE_TOOLS: ReadonlySet<string> = new Set(
  (
    'table csvkit profile mdtable sheetsplit chart sqlgen mock ' +
    'json jsonquery jsonkit tree config diff har playground codeimage encode regex text extract lists ' +
    'markdown mdkit codeformat textpdf diagram notes ' +
    'pdf pages pdfview compare pdfpages stamp signrequest pdf-images image-pdf ' +
    'pdfsign pdfbookmarks pdfcolours ' +
    'audio spectrum captions videotransform imagediff markup finish'
  ).split(' '),
)
