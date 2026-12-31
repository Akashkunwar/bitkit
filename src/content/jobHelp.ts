import { jobWords } from './jobs'
import type { ToolHelp } from './toolHelp'

/**
 * The words on each page in src/lib/jobPages.ts, by its address. Hindi is in
 * jobHelpHi.ts. Say what is special about this one job. What is true of the
 * whole tool is already in toolNotes, and two pages with the same text help
 * nobody. The marks of RichText work here, such as [[compress]].
 */
export const JOB_HELP: Record<string, ToolHelp> = {
  // Calculators and developer pages: src/content/jobs.
  ...jobWords('en'),
  '/compress-image-to-20kb': {
    about:
      'Exam boards, banks and job portals often ask for a signature or thumbnail of 20 KB or less. The limit is already set here. The quality is lowered first, and if that is not enough the picture is also made smaller in pixels, until it fits.',
    steps: [
      'Drop your signature or photo. Crop away the empty paper first, because it uses up the limit.',
      'If the form also names a size in pixels, type the width and height.',
      'Compress, check that it is still readable, and download it.',
    ],
    questions: [
      {
        q: 'My signature looks blurred at 20 KB. What helps?',
        a: 'Photograph it on plain white paper in good light and crop close to the ink. A clean background takes almost no space, so more is left for the lines.',
      },
      {
        q: 'Should I choose JPEG or PNG for the form?',
        a: 'JPEG, unless the form says otherwise. PNG cannot lower its quality, so it only fits by losing pixels.',
      },
      {
        q: 'The form also has a smallest size. What then?',
        a: 'If the result is below it, type a larger limit just under the maximum, or a larger width and height, and compress again.',
      },
    ],
  },
  '/compress-image-to-50kb': {
    about:
      'Passport-style photos for online forms are often limited to 50 KB. The limit is already set here, and the tool keeps the best quality that fits under it. A face photo of around 400 × 500 pixels usually still looks good at this size.',
    steps: [
      'Drop your photo, or a whole batch.',
      'Add the width and height if the form asks for them, such as 350 × 450.',
      'Compress and download. The new size is shown beside the old one.',
    ],
    questions: [
      {
        q: 'Is it exactly 50 KB?',
        a: 'It is always at or just under 50 KB, because forms refuse anything above their limit. Here 1 KB is 1024 bytes.',
      },
      {
        q: 'Why did my photo lose pixels as well?',
        a: 'A 12 megapixel photo cannot fit in 50 KB at a decent quality. A smaller picture with clear detail looks better than a large one full of blocks.',
      },
      {
        q: 'I need a passport photo in a fixed size. Is this the right page?',
        a: 'Start with [[passport]]. It crops to the size a country asks for and can also meet a limit in KB.',
      },
    ],
  },
  '/compress-image-to-100kb': {
    about:
      'A 100 KB limit is common for photos of ID cards and for profile pictures. The limit is already set. A phone photo of several megabytes has to shrink a lot, so the quality drops a little and the width drops too. At reading size you will hardly see it.',
    steps: [
      'Drop your pictures. You can do many at once, and each one gets its own limit of 100 KB.',
      'Keep JPEG for photos and scans.',
      'Compress, zoom in on names and numbers to check them, then download.',
    ],
    questions: [
      {
        q: 'Will the text on my ID card stay readable?',
        a: 'Usually, if the card fills the picture. Crop away the table around it first, so the space goes to the card.',
      },
      {
        q: 'Does the limit count for each picture or for all together?',
        a: 'For each picture.',
      },
      {
        q: 'Can I send several pictures as one file?',
        a: 'Yes. Put them into a single PDF with [[image-pdf]].',
      },
    ],
  },
  '/compress-image-to-200kb': {
    about:
      'Certificates, marksheets and photos of documents often have a 200 KB limit. That is enough for a full page to stay readable if the scan is clean. The limit is already set here.',
    steps: [
      'Drop the photo or scan of your page.',
      'Leave the width and height empty, so the most detail is kept.',
      'Compress, read the smallest print on the result, and download it.',
    ],
    questions: [
      {
        q: 'The small print is not clear. What can I do?',
        a: 'Crop the picture to the paper itself, and take the photo straight from above in daylight. Shadows and table edges use up space.',
      },
      {
        q: 'The form wants a PDF under 200 KB, not a picture.',
        a: 'Make the PDF with [[image-pdf]], then bring it under the limit with [[shrink]].',
      },
      {
        q: 'Does this remove the location from my photo?',
        a: 'Yes. The picture is written again without its hidden camera and location details.',
      },
    ],
  },
  '/heic-to-jpg': {
    about:
      'iPhones save photos as HEIC, which many websites, older computers and some printers cannot open. JPG opens everywhere. The whole picture and its size in pixels are kept, and it is turned the right way up.',
    steps: [
      'Drop your .heic files, one or many. JPG is already chosen.',
      'Leave the quality high for printing, or lower it for smaller files.',
      'Convert, then download them one by one or together in a ZIP.',
    ],
    questions: [
      {
        q: 'Why does the first photo take longer?',
        a: 'Most browsers cannot read HEIC by themselves, so a decoder is loaded the first time. After that it is quick.',
      },
      {
        q: 'What happens to a Live Photo?',
        a: 'You get the still picture. The short video is a separate file on your iPhone and is not part of the HEIC.',
      },
      {
        q: 'Can I stop my iPhone from making HEIC files?',
        a: 'Yes. In Settings, open Camera, then Formats, and choose Most Compatible. New photos are then saved as JPG.',
      },
    ],
  },
  '/png-to-jpg': {
    about:
      'PNG keeps every pixel, so a photo saved as PNG can be many times larger than it needs to be. JPG is much smaller and is accepted by nearly every form. For screenshots with small text, look at the edges of the letters before you delete the PNG.',
    steps: [
      'Drop your PNG files. JPG is already chosen.',
      'If the picture has see-through areas, choose the colour that should fill them.',
      'Convert and download.',
    ],
    questions: [
      {
        q: 'What happens to a see-through background?',
        a: 'JPG has no see-through areas, so they are filled with the colour you choose. To keep them, stay with PNG or use WebP.',
      },
      {
        q: 'Why is my JPG larger than the PNG?',
        a: 'That happens with flat drawings, logos and simple screenshots, which PNG stores very well. Keep the PNG in that case.',
      },
      {
        q: 'Can I turn it back into the same PNG later?',
        a: 'No. JPG leaves out fine detail for good, so keep the original if you need it.',
      },
    ],
  },
  '/jpg-to-png': {
    about:
      'Every time a JPG is edited and saved it loses a little more. A PNG does not, so it is a good format to work in. It does not bring back detail the JPG has already lost, and the file will be larger.',
    steps: [
      'Drop your JPG files. PNG is already chosen.',
      'Set a smaller size if you do not need all the pixels.',
      'Convert and download.',
    ],
    questions: [
      {
        q: 'Will the picture look better as a PNG?',
        a: 'No, it looks the same. It only stops getting worse when you save it again.',
      },
      {
        q: 'Does it make the background see-through?',
        a: 'No, changing the format does not do that. [[cutout]] removes the background and saves a see-through PNG.',
      },
      {
        q: 'Why is the PNG so much larger?',
        a: 'PNG stores every pixel exactly, noise included. For sending or uploading, keep the JPG.',
      },
    ],
  },
  '/webp-to-jpg': {
    about:
      'Pictures saved from websites are often WebP, and some editors, printers and upload forms still refuse them. A JPG opens anywhere. The picture keeps its size in pixels.',
    steps: [
      'Drop your .webp files. JPG is already chosen.',
      'Pick a colour for see-through areas, if there are any.',
      'Convert and download.',
    ],
    questions: [
      {
        q: 'Why did my browser save a WebP at all?',
        a: 'Many websites send WebP because it loads faster. The browser saves what it was sent.',
      },
      {
        q: 'Can it convert a moving WebP?',
        a: 'You get one still picture from it. JPG cannot move.',
      },
      {
        q: 'Would PNG be better?',
        a: 'For a logo, a drawing or anything see-through, yes. For a photo, JPG gives a smaller file.',
      },
    ],
  },
  '/webp-to-png': {
    about:
      'Stickers, logos and icons from the web are often WebP with a see-through background. PNG keeps that background and opens in every editor, in Word and in slides.',
    steps: ['Drop your .webp files. PNG is already chosen.', 'Convert them.', 'Download one, or all of them in a ZIP.'],
    questions: [
      {
        q: 'Is the see-through background kept?',
        a: 'Yes, soft edges included.',
      },
      {
        q: 'Does it lose quality?',
        a: 'No. PNG stores exactly what the WebP shows, so the file is usually larger.',
      },
      {
        q: 'What about a moving sticker?',
        a: 'The PNG holds one still picture from it.',
      },
    ],
  },
  '/jpg-to-webp': {
    about:
      'WebP usually needs clearly less space than a JPG that looks the same, so pages with many pictures open faster. Every current browser shows it. Keep your JPGs too, because WebP saves the picture again and some older programs cannot open it.',
    steps: [
      'Drop your JPG files. WebP is already chosen.',
      'Set the widest size your page shows. This often saves more than the format does.',
      'Convert, compare the sizes, and download.',
    ],
    questions: [
      {
        q: 'Which quality should I use for a website?',
        a: 'Start around 80 percent and look at faces and text. Lower it until you see a difference, then go one step back.',
      },
      {
        q: 'Will it work in Safari?',
        a: 'Safari shows WebP from version 14. A few older browsers cannot save as WebP, and the page tells you if yours is one of them.',
      },
      {
        q: 'Is AVIF smaller still?',
        a: 'Often, yes, but fewer browsers can write it. If yours can, choose AVIF in the format list.',
      },
    ],
  },
  '/jpg-to-pdf': {
    about:
      'Turn photos of paper, receipts or homework into one PDF that is easy to send and print. Every picture becomes a page. JPG, PNG and iPhone photos can be mixed.',
    steps: [
      'Drop your pictures, or choose them from your phone.',
      'Drag them into the order you want and turn any that lie on their side.',
      'Choose the page size, such as A4, and create the PDF.',
    ],
    questions: [
      {
        q: 'Do my pictures lose quality?',
        a: 'Only as much as the quality setting you choose. Pick the highest one for printing, and a smaller one for email.',
      },
      {
        q: 'Can I put two pictures on one page?',
        a: 'Make a collage first with [[collage]], then add it here as one picture.',
      },
      {
        q: 'My form has a limit in KB.',
        a: 'Make the PDF here, then bring it under the limit with [[shrink]].',
      },
    ],
  },
  '/compress-pdf-to-100kb': {
    about:
      '100 KB is a very tight limit for a PDF. It works well for one page, or two clean pages. The limit is already set here, and the tool lowers the sharpness of the pictures step by step until the file fits.',
    steps: [
      'Drop your PDF. Delete pages the form does not need first, because every page shares the 100 KB.',
      'Keep the limit at 100 KB and shrink it.',
      'Read the smallest print on the result before you upload it.',
    ],
    questions: [
      {
        q: 'It says the limit cannot be reached. What now?',
        a: 'Press **Use pages as pictures**, which makes scans smaller still. If that is not enough, split the file or send only the page that matters. [[pages]] does both.',
      },
      {
        q: 'Would a black and white scan be smaller?',
        a: 'Often, yes. Colour uses a lot of space. Tick **Pictures without colour** before you shrink.',
      },
      {
        q: 'Can I still select the text afterwards?',
        a: 'Yes, with **Keep the text**, which is chosen for you. Only **Pages as pictures** gives that up, so keep your original if you use it.',
      },
    ],
  },
  '/compress-pdf-to-200kb': {
    about:
      'Many government and university forms accept certificates up to 200 KB. The limit is already set. One to three scanned pages usually fit and stay easy to read.',
    steps: [
      'Drop the PDF of your certificate or letter.',
      'Shrink it. The page shows the old and the new size.',
      'Open the result, check stamps, names and numbers, and save it.',
    ],
    questions: [
      {
        q: 'Why is my two page scan several megabytes?',
        a: 'Scanner apps store each page as a large photo. Showing the same page at a normal reading size needs far less.',
      },
      {
        q: 'My certificate is a photo, not a PDF.',
        a: 'Turn it into a PDF with [[image-pdf]] first, or keep it as a picture and use [[compress]].',
      },
      {
        q: 'Can I shrink several certificates at once?',
        a: 'Yes. Drop them all. Each gets the same limit, and you get them back in one ZIP.',
      },
    ],
  },
  '/compress-pdf-to-500kb': {
    about:
      'A 500 KB limit suits an application of a few pages, a CV with a photo or a set of receipts. The limit is already set, and most scans of up to about ten pages can meet it.',
    steps: [
      'Put all your pages into one PDF. If they are separate files, merge them first.',
      'Drop the file and shrink it.',
      'Look through the pages, then save the PDF.',
    ],
    questions: [
      {
        q: 'My CV is already text and only 300 KB. Should I shrink it?',
        a: 'No, it is under the limit already. If you do shrink it, stay with **Keep the text**, so that recruiting software can still read the words.',
      },
      {
        q: 'How do I put several PDFs into one?',
        a: 'Join them with [[pages]], then come back here.',
      },
      {
        q: 'Which quality gives the best result?',
        a: 'Reading suits most pages. Try Print if the result is far below 500 KB, since there is room for more detail.',
      },
    ],
  },
  '/compress-pdf-to-1mb': {
    about:
      '1 MB is a common limit for uploads and a friendly size for email and chat. The limit is already set. Scanned reports, contracts and notes usually fit and stay sharp enough to read on a screen.',
    steps: [
      'Drop your PDF.',
      'Shrink it with the limit of 1 MB.',
      'Check a page with small text or a drawing, then save.',
    ],
    questions: [
      {
        q: 'My file is a text report with a few charts. Will this help?',
        a: 'Yes. The text stays text, and only the pictures get smaller. If the file was saved wastefully, **No quality loss** may already be enough.',
      },
      {
        q: 'Is 1 MB the same as 1000 KB?',
        a: 'Here 1 MB is 1024 KB. If a form counts 1000 KB, type 1000kb as the limit.',
      },
      {
        q: 'My mail app allows 25 MB. Do I need this?',
        a: 'Not for sending, but a smaller file opens faster for someone on a phone.',
      },
    ],
  },
  '/merge-pdf': {
    about:
      'Put a cover letter, a form and its attachments into one PDF, so nothing gets lost on the way. The pages are copied as they are: text can still be selected, links stay, and the quality does not change.',
    steps: [
      'Drop your PDFs, and photos too if you have some.',
      'Put the files in order with the arrows, or drag single pages where you want them. Untick a page to leave it out.',
      'Press Merge and save the new file.',
    ],
    questions: [
      {
        q: 'Can I add only some pages of a file?',
        a: 'Yes. Type the pages next to the file, such as 1-3, 5, or untick the ones you do not need.',
      },
      {
        q: 'The pages have different sizes. Is that a problem?',
        a: 'No. Every page keeps its own size and direction.',
      },
      {
        q: 'Can I merge pictures and PDFs together?',
        a: 'Yes. JPG and PNG files go in like PDFs. You choose if their pages match the PDF, are A4, or are only as big as the photo.',
      },
    ],
  },
  '/split-pdf': {
    about:
      'Cut a PDF into several, for example to send each payslip or chapter to a different person. Make a file for each page, cut where you tap, or let the size or the bookmarks decide. The new files come in one ZIP.',
    steps: [
      'Drop a PDF, or several at once.',
      'Choose when a new file starts: for each page, where you cut, every few pages, by file size, or at bookmarks.',
      'Check the list of new files, then split and save the ZIP. Each file carries the name of your PDF and its pages.',
    ],
    questions: [
      {
        q: 'I want pages 1 to 5 in one file, not five files.',
        a: 'Choose **Where I cut** and tap page 6, or type 1-5 and the rest. For one part only, use Extract.',
      },
      {
        q: 'How do I open a ZIP on a phone?',
        a: 'Tap it in the Files app. iPhone and most Android phones unpack it on the spot.',
      },
      {
        q: 'Does splitting lower the quality?',
        a: 'No. Each page is copied as it is, with its text.',
      },
    ],
  },
  '/extract-pdf-pages': {
    about:
      'Take just the chapter, the invoice or the signed page out of a long PDF. The pages you name go into one new file, and your original is not changed.',
    steps: [
      'Drop a PDF, or several at once. You see every page.',
      'Tick the pages you want, or type them, such as 1-3, 5.',
      'Press Extract and save the new PDF.',
    ],
    questions: [
      {
        q: 'Do I type the number printed on the page?',
        a: 'No, count from the first page of the file. A book with a cover and contents may print 1 on the fifth page.',
      },
      {
        q: 'Can I keep everything except a few pages?',
        a: 'That is quicker with Delete pages, where you tick the ones to leave out.',
      },
      {
        q: 'Can the text in the new file still be searched?',
        a: 'Yes, if it could be searched before. Nothing is turned into a picture.',
      },
    ],
  },
  '/delete-pdf-pages': {
    about:
      'Drop blank scans, adverts, duplicate pages or anything you do not want to pass on. The pages that stay keep their order, their text and their quality, and the result is a new file.',
    steps: [
      'Drop a PDF, or several at once.',
      'Tap the pages to remove, or type them, such as 2, 5-7.',
      'Press the button and check the new file before you send it.',
    ],
    questions: [
      {
        q: 'Are the deleted pages really gone from the new file?',
        a: 'Yes, they are not in it. Your original file still has them, so send the new one.',
      },
      {
        q: 'The pages are too small to read.',
        a: 'Open the file in [[pdf]]. It shows one large page at a time, and you can delete pages there too.',
      },
      {
        q: 'Can I delete a sentence instead of a page?',
        a: 'Not here. Open the file in [[pdf]] and use **Redact** there, which takes the words out of the file and not only out of sight.',
      },
    ],
  },
  '/rotate-pdf': {
    about:
      'Scans often come out sideways, and turning the view in a PDF reader lasts only until you close it. This saves the turn in the file, so it opens the right way up for everyone.',
    steps: [
      'Drop a PDF, or several at once.',
      'Every page is ticked at first. Untick the ones that are already right, then choose Left, Right or Upside down.',
      'Save the new file.',
    ],
    questions: [
      {
        q: 'Which way is Right?',
        a: 'Clockwise by a quarter turn. If the top of the text points to the left, choose Right.',
      },
      {
        q: 'Can I turn only one page?',
        a: 'Yes. Press the round arrow under that page, and leave the others as they are.',
      },
      {
        q: 'My scan is only slightly crooked.',
        a: 'This turns pages by quarter turns. For a small tilt, scan the page again, or straighten the photo in [[rotate-flip]] before you make the PDF.',
      },
    ],
  },
  '/crop-pdf': {
    about:
      'Cut wide white margins so that a page is larger on a small screen, or remove a strip along one edge. Use one frame for all pages or a different one for each. The text can still be selected.',
    steps: [
      'Drop a PDF, or several at once.',
      'Pull the frame over the part you want to keep, or press **Trim empty margins**. You can also type the size in mm or inches.',
      'Crop, look at the result, and save it.',
    ],
    questions: [
      {
        q: 'Is the cut part deleted?',
        a: 'No, it is only hidden, and someone with a PDF editor can bring it back. Never use cropping to hide private details. **Redact** in [[pdf]] removes them.',
      },
      {
        q: 'Can I crop one page differently?',
        a: 'Yes. Choose **Each page its own**, go to the page, and pull its frame.',
      },
      {
        q: 'Why does it still print small?',
        a: 'Choose “fit to page” in the print window. The page is now smaller than the paper.',
      },
    ],
  },
  '/pdf-to-jpg': {
    about:
      'Turn PDF pages into JPG pictures for a chat, a website or a form that takes only images. Each page becomes one picture, at the sharpness you choose.',
    steps: [
      'Drop a PDF. JPEG is already chosen.',
      'Pick the pages and the resolution: 150 DPI for screens, 300 DPI for print.',
      'Download one page, or all of them in a ZIP.',
    ],
    questions: [
      {
        q: 'The form wants a JPG under a certain size.',
        a: 'Save the page here, then bring it under the limit with [[compress]].',
      },
      {
        q: 'Can I get all pages in one long picture?',
        a: 'Download them, then stack them with [[collage]].',
      },
      {
        q: 'JPG and JPEG, is there a difference?',
        a: 'No, only the name. Both open the same way.',
      },
    ],
  },
  '/pdf-to-png': {
    about:
      'PNG keeps letters, thin lines and flat colours sharp, which makes it the better choice for slides, plans, tables and screenshots of documents. Files are larger than JPG when a page holds photos.',
    steps: [
      'Drop a PDF. PNG is already chosen.',
      'Pick the pages and the resolution. 150 DPI suits screens.',
      'Download one page, or all of them in a ZIP.',
    ],
    questions: [
      {
        q: 'Is the page background see-through?',
        a: 'No, pages are drawn on white, as they would be printed.',
      },
      {
        q: 'How large are the pictures?',
        a: 'An A4 page at 150 DPI is about 1240 × 1754 pixels, and twice that each way at 300 DPI.',
      },
      {
        q: 'I need a drawing I can scale without blur.',
        a: 'A PNG has a fixed number of pixels, so choose a high resolution. Some design apps can also open the PDF itself and keep the lines.',
      },
    ],
  },
  '/pdf-to-word': {
    about:
      'Get the words of a PDF into a Word file, so you can edit them instead of typing them again. Headings, paragraphs and lists are rebuilt. Pictures, columns and the exact look are not, so expect to tidy up a designed page.',
    steps: [
      'Drop a PDF whose text you can select with the mouse.',
      'Look at the preview, and leave out repeated headers and footers if you like.',
      'Save it as a Word file.',
    ],
    questions: [
      {
        q: 'My PDF is a scan and nothing comes out.',
        a: 'A scan is a picture of text. Open it in [[ocr]], which reads the pages and saves them for Word.',
      },
      {
        q: 'Does it open in Google Docs and LibreOffice?',
        a: 'Yes. It is an ordinary .docx file.',
      },
      {
        q: 'I only want to fill in or sign the PDF.',
        a: 'You do not need Word for that. Use [[forms]] to fill in a form, or [[pdf]] to sign and write on a page.',
      },
    ],
  },
  '/word-to-pdf': {
    about:
      'Make a PDF from a .docx file without Microsoft Office. Clean text keeps the words, headings, lists, tables, pictures, links and footnotes in one tidy style. Like the original keeps the fonts, colours, columns and headers of the file.',
    steps: [
      'Drop your Word file.',
      'Choose clean text or the look of the original. For clean text you can set the paper, margins, header and footer.',
      'Read the preview, then save the PDF.',
    ],
    questions: [
      {
        q: 'My document has pictures and a careful layout.',
        a: 'Choose Like the original, which draws the pages as Word lays them out. If you have Word, its own Save as PDF is the most exact. For pictures of the pages, use [[doc-image]].',
      },
      {
        q: 'It will not open my .doc file.',
        a: 'That is the format from before 2007. Open it in Word, Google Docs or LibreOffice, save it as .docx, and try again.',
      },
      {
        q: 'Can I convert several files at once?',
        a: 'Yes. Drop them together, look at each one, and save a ZIP with one PDF for each. A file that cannot be read does not stop the others.',
      },
    ],
  },
  '/excel-to-pdf': {
    about:
      'Turn a spreadsheet into a PDF that anyone can read without Excel. Dates, currency and percentages look as they do in the sheet, and the first row is repeated on every page. Charts, colours and merged cells are not carried over.',
    steps: [
      'Drop an .xlsx, .ods or .csv file.',
      'Choose the paper size, and what to do with wide tables.',
      'Check the preview, then save the PDF.',
    ],
    questions: [
      {
        q: 'Are formulas kept?',
        a: 'You see their last result, as Excel saved it. A PDF cannot calculate.',
      },
      {
        q: 'My table is too wide for the page.',
        a: 'Wide tables turn the page sideways and use smaller letters. For very wide ones, choose More columns on next pages. Columns you hide in Excel are left out.',
      },
      {
        q: 'It will not open my .xls file.',
        a: 'That is the older format. Save it as .xlsx in Excel, Google Sheets or LibreOffice first.',
      },
    ],
  },
  '/watermark-pdf': {
    about:
      'Write DRAFT, COPY, CONFIDENTIAL or a name across the pages, so everyone can see what the file is. You choose the words, the size, the angle and how strong the mark is, and the text under it can still be read.',
    steps: [
      'Drop a PDF. The watermark is already switched on.',
      'Type your words and set the size, angle and strength. The preview shows a page.',
      'Choose the pages, then apply and download.',
    ],
    questions: [
      {
        q: 'Can the watermark be removed?',
        a: 'By someone with the right software, yes. It shows what the file is, but does not protect it. For that, set a password with [[pdflock]].',
      },
      {
        q: 'I want to write “only for the bank” on a copy of my ID.',
        a: 'That is a good use. Name the purpose and the date in the watermark, so the copy is of little use elsewhere.',
      },
      {
        q: 'My ID is a photo, not a PDF.',
        a: 'Write on the photo with [[finish]], or make a PDF from it first.',
      },
    ],
  },
  '/add-page-numbers-to-pdf': {
    about:
      'Number the pages of a thesis, a contract or a merged set of files, so people can say which page they mean. You choose the place, the style and the number to start at, and the original text stays selectable.',
    steps: [
      'Drop a PDF. Page numbers are already switched on.',
      'Choose the place and the style, such as “1” or “1 / 12”.',
      'Leave out the cover page if you like, then apply and download.',
    ],
    questions: [
      {
        q: 'Can I start at a number other than 1?',
        a: 'Yes. Set the number to start at, for example when this is part two of a longer document.',
      },
      {
        q: 'The file already has page numbers.',
        a: 'The new ones are drawn on top and do not remove the old ones, so put them in another corner.',
      },
      {
        q: 'I merged several files. Should I number before or after?',
        a: 'After. Then the numbers run through the whole file.',
      },
    ],
  },
  '/protect-pdf': {
    about:
      'Lock a payslip, a bank statement or a contract before you send it. Nobody can open the file without the password you choose. It uses AES-256, the strongest lock a PDF can have.',
    steps: [
      'Drop a PDF that has no password yet.',
      'Type a password twice. A few random words are better than one short word.',
      'Download the locked file and open it once to test the password.',
    ],
    questions: [
      {
        q: 'How should I send the password?',
        a: 'By another way than the file. If the PDF goes by email, tell the password by phone or in a text message.',
      },
      {
        q: 'What if I forget it?',
        a: 'Nobody can open the file then. Keep your original, or store the password in a password manager.',
      },
      {
        q: 'Can I make a strong password here?',
        a: 'Yes, [[password]] makes one, and the words it can use are easy to read out on the phone.',
      },
    ],
  },
  '/unlock-pdf': {
    about:
      'Banks and employers often send PDFs that ask for a password every time. If you know it, you can save a copy that opens straight away. It does not guess or break passwords.',
    steps: [
      'Drop the locked PDF.',
      'Type its password.',
      'Download the copy without a password, and keep it somewhere safe.',
    ],
    questions: [
      {
        q: 'I do not know the password.',
        a: 'Look in the message that came with the file. Statements often use a date of birth or part of an account number, and the sender explains which. Without it, the file cannot be opened.',
      },
      {
        q: 'It opens without a password, but I cannot print or copy.',
        a: 'Then it only has an owner password with limits. Drop it here to see what it says, and ask the owner if you may change them.',
      },
      {
        q: 'Is the content changed?',
        a: 'No. Only the lock is taken off.',
      },
    ],
  },
}
