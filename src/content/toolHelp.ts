/**
 * What each tool is for and how to use it, in plain English. The Hindi copy is
 * in toolHelpHi.ts, and the pages for one exact job are in jobHelp.ts.
 *
 * One entry here does three jobs: src/app/PageHelp.tsx shows it under the tool,
 * the build writes it into the tool's static page for search engines and link
 * previews, and `questions` also go into the page as FAQ data. None of it is in
 * the app bundle: each page fetches its own few lines from /help. A tool
 * without an entry gets steps worked out from its catalogue entry, so a new
 * tool is never blank, but a hand-written entry is better.
 */
export type ToolHelp = {
  /** Two or three sentences: what it does, and what it does not do. */
  about: string
  /** What to do, in order. */
  steps: string[]
  /** Three to five questions people really ask, each with a short, true answer. */
  questions?: { q: string; a: string }[]
  /** For a calculator: the sum, what its letters stand for, and one example worked through line by line. */
  formula?: { sum: string[]; letters?: string[]; example: string[] }
}

export const TOOL_HELP: Record<string, ToolHelp> = {
  // --- Daily ---------------------------------------------------------------
  convert: {
    about:
      'Turn a Unix timestamp into a readable date and see the same moment in other time zones. Work out a percentage, add GST or take it out of a price, and split a bill between people.',
    steps: [
      'Choose Time, Percent or GST at the top.',
      'Type a value, such as 1710000000 or 2026-03-09T12:00:00Z.',
      'Copy the line you need from the results.',
    ],
  },
  calculator: {
    about:
      'A scientific calculator you can type into. It reads whole expressions such as 2π, 200 + 18%, sin 30, 5! and √2, shows a live answer, and keeps a memory and a history on your device.',
    steps: [
      'Type an expression, or press the keys on screen. On a phone, the keyboard button opens the letters.',
      'Switch between degrees and radians, and press 2nd for the inverse functions.',
      'Press = to save the answer to your history, then tap a past result to use it again.',
    ],
    questions: [
      {
        q: 'How do I work out a percentage?',
        a: '10% of 200 is 20, 200 + 10% is 220, and 10% off 200 is 180.',
      },
      {
        q: 'How many digits does it keep?',
        a: 'All of them for whole numbers and fractions: 123456789 × 987654321 is shown in full, and 100! has a button for all 158 digits. Answers with a root or a sine are right to about 15 digits. The sign ≈ means that the answer goes on.',
      },
      {
        q: 'Why is 2e+3 two thousand?',
        a: 'Typed like that it is short for 2 × 10³. For 2.718… press the e key, or type 2*e+3.',
      },
      {
        q: 'Can it write 12,34,567 instead of 1,234,567?',
        a: 'Yes. Press the 1,00,000 or 100,000 button above the answer. Every tool then writes numbers that way.',
      },
    ],
  },
  graph: {
    about:
      'Draw the graph of a function, an equation or an inequality, as many as twelve at once. Any letter you leave open gets a slider, and the points where lines cross, meet the axes or turn are worked out for you.',
    steps: [
      'Type a line, such as y = x^2 - 3 or x^2 + y^2 = 9, or open an example.',
      'Drag the graph to move it, and zoom with two fingers, the mouse wheel or the buttons.',
      'Use letters such as a and b for sliders: y = a x^2 + b.',
      'Read the crossings in the list below, then download or copy the picture, or send a link that opens the same graph.',
    ],
    questions: [
      {
        q: 'What can I type?',
        a: 'Lines such as y = 2x + 1, equations such as x^2 + y^2 = 9 or x = 4, and inequalities such as y < 2x. It knows sqrt, |x|, sin, cos, tan, sec, csc, cot, asin, acos, atan, ln, log and e^x. Give a line a name with f(x) = x^2 and use f(x) in other lines.',
      },
      {
        q: 'How do I solve two equations together?',
        a: 'Write each on its own line, such as 2x + y = 7 and x - y = 2. The point where they cross, (3, 1), is the answer. Only crossings in view are listed, so zoom out if you see none.',
      },
      {
        q: 'Why does my circle look like an egg?',
        a: 'The two axes have different scales. Open “Set the window by numbers” and press “Same scale on both axes”.',
      },
      {
        q: 'Are the points exact?',
        a: 'They are worked out to about 10 digits and shown with 4 decimals or more, depending on the zoom. Two curves that only touch each other can be missed when both are equations such as circles.',
      },
    ],
  },
  units: {
    about:
      'Convert length, area, volume, weight, temperature, speed, time, data size, pressure, energy, power, angle, fuel economy and more. Every unit in the group is shown at once, so you can read several answers from one number.',
    steps: [
      'Pick a quantity, such as Weight or Temperature.',
      'Type the amount and choose the unit you have.',
      'Read the answer, or scroll the table to see the same value in every other unit.',
    ],
  },
  finance: {
    about:
      'Work out a loan EMI with its fee and total interest, put two or three loans side by side, and plan a SIP, a one-time investment, a monthly withdrawal or a savings goal. It also does compound interest, CAGR, XIRR for amounts on any date, and two discounts in a row.',
    steps: [
      'Choose the calculator you need and your currency.',
      'Enter the amount, the yearly rate and the time.',
      'Read the result, and copy or download the schedule if you want it in a spreadsheet.',
    ],
  },
  incometax: {
    about:
      'Compare what you would pay in income tax in India under the old and the new regime, for tax year 2026-27 or the year before. It counts the standard deduction, house rent, 80C, 80D, NPS and home loan interest with their limits, the rebate, surcharge with marginal relief, and cess, and shows the tax slab by slab.',
    steps: [
      'Choose the year in which you earned the money.',
      'Fill in your income, your age, and whether you have a salary.',
      'Add the deductions and the house rent you would claim in the old regime.',
      'Compare the two totals, and read the table to see how each one adds up.',
    ],
  },
  mortgage: {
    about:
      'Work out the monthly payment on a home, with property tax, insurance and fees if you pay them. Add extra payments every month, once a year or one time, and see the interest saved, the new end date and a schedule for every month.',
    steps: [
      'Choose your currency, and enter the price, the down payment, the rate and the term.',
      'Add the tax, insurance and fees you pay with it.',
      'Enter extra payments to see how much interest and time they save.',
      'Look at the schedule by month or by year, and download it as a CSV file.',
    ],
  },
  savings: {
    about:
      'See what an Indian savings account is worth at the end: a fixed deposit with interest at the end or paid out, a monthly recurring deposit, PPF, EPF or Sukanya Samriddhi. The official rates are filled in with the date they were checked, and you can change them.',
    steps: [
      'Choose the kind of account.',
      'Enter what you put in, the interest rate and the time.',
      'Read the amount and the end date, and open the table to see each year.',
    ],
  },
  retirement: {
    about:
      'Work out how much money you need to stop working, how long your plan of today lasts, and what to invest each month to get there. For NPS, see the money at 60, how much you can take out, and the pension the rest buys. You can change every rate.',
    steps: [
      'Choose “How much you need” or “NPS pension”.',
      'Fill in your age, what you spend and what you put aside.',
      'Read the result, then try a lower return and higher prices.',
    ],
  },
  links: {
    about:
      'Make a WhatsApp chat link with a message already typed in, a campaign link with UTM tags, a contact card or a calendar event. Links are built from what you type and are never shortened or tracked.',
    steps: [
      'Choose WhatsApp, UTM, vCard or Event.',
      'Fill in the fields. For WhatsApp, choose the country or type the full number with a +.',
      'Copy or open the result, or download the contact or event file.',
    ],
  },
  password: {
    about:
      'Generate strong random passwords, API tokens and PINs. You choose the length and the kinds of characters, and can leave out look-alikes such as 0 and O. A strength score shows how hard each one is to guess.',
    steps: [
      'Choose Password, API token or PIN.',
      'Set the length and the characters to include.',
      'Copy a result, or press Regenerate for new ones.',
    ],
  },
  qr: {
    about:
      'Make a QR code for a link, text, UPI payment, email, phone number, Wi-Fi network, contact card, location or calendar event, with your own colours, shapes and logo. Turn a list or a CSV file into as many as 500 codes at once, or scan a code from a picture.',
    steps: [
      'Choose what the code should hold and fill in the details.',
      'Pick a ready design or your own colours and logo, and save the look as a template if you will use it again.',
      'Download it, then test it with your phone before you print it.',
    ],
  },
  barcode: {
    about:
      'Create Code 128, EAN-13, EAN-8, UPC-A and Code 39 barcodes, one at a time or many at once, and print them as a sheet of labels. It can also read a barcode from a picture or your camera.',
    steps: [
      'Choose the barcode type. Code 128 takes any text.',
      'Type the value, or switch on “many at once” and enter one per line.',
      'Download a PNG or SVG, or print a label sheet.',
    ],
  },
  meet: {
    about:
      'Find a meeting time that suits people in different cities. It shows the best hours for everyone, or the closest ones when no hour suits all, with the local time and working day of each person.',
    steps: [
      'Search for each city and set the working hours of each person.',
      'Pick the date and length, and take a suggested time or press any hour.',
      'Copy the times, send a link that opens the same plan, or save a calendar file.',
    ],
  },
  age: {
    about:
      'Find an exact age, or the gap between any two dates, in years, months and days. The same gap is also shown in weeks, days, hours, minutes and weekdays, along with the next anniversary.',
    steps: [
      'Set the first date to a birthday or a start date.',
      'Leave the second date as today, or pick another one.',
      'Read the result, or copy the summary.',
    ],
  },
  deadline: {
    about:
      'Count forward or back by working days, skipping weekends, the public holidays of your country and your own days off. It can also tell you how many working days lie between two dates. Alternate Saturdays work too, such as the second and fourth one that banks in India take off.',
    steps: [
      'Choose “Add working days” or “Count between dates”.',
      'Enter the start date and the number of days. A negative number counts back.',
      'Choose your working week and your country, and untick the holidays you work on.',
      'Add your own days off, one on each line, such as “26/01/2027 Republic Day” or “24 Dec to 1 Jan 2027”. They are kept for next time.',
    ],
    questions: [
      {
        q: 'Does the start date count?',
        a: 'Not when you add working days: one working day after a Friday is the next Monday. When you count between two dates, both of them are counted.',
      },
      {
        q: 'Which countries have a holiday list?',
        a: 'India, the United States, the United Kingdom, Ireland, Canada, Australia, New Zealand, Singapore, Germany, France and the euro area banks. States and regions often add days of their own, which you can type in.',
      },
    ],
  },
  timers: {
    about:
      'Countdown timers, an alarm clock, a stopwatch, a Pomodoro timer with tasks, workout intervals and a countdown to a date on one page. They follow the real clock and go on while you use other tools or reload the page.',
    steps: [
      'Choose Countdown, Alarm, Stopwatch, Pomodoro, Intervals or To a date.',
      'Set the time, or press a ready one such as 5 or 25 minutes.',
      'Press Start. The time left also shows in the top bar and in the tab title.',
    ],
  },
  live: {
    about:
      'A large clock for a desk, a classroom or a second screen, with digital, flip and analogue faces. World clock shows the time in up to 24 cities at once, how far each is ahead or behind, and whether it is day or night there.',
    steps: [
      'Choose One clock and a clock face, or World clock for several cities.',
      'In World clock, type a city or a country under Add a city. The arrow on a card moves it up, the cross removes it.',
      'Drag sideways to see an earlier or later time everywhere, and press Back to now when you are done.',
    ],
    questions: [
      {
        q: 'Does it know about summer time?',
        a: 'Yes. The times come from your own browser, which knows when the clocks change in each country.',
      },
      {
        q: 'Will my cities still be here next time?',
        a: 'Yes, in this browser. The address of the page holds them too, so you can bookmark it or send it to somebody.',
      },
      {
        q: 'What counts as day?',
        a: 'From 6 in the morning until 6 in the evening by the clock of that city. It is a quick guide for calling somebody, not the real sunrise.',
      },
    ],
  },
  habits: {
    about:
      'Tick the days you did something you want to keep doing, and see the streak grow. A habit can be for every day or for a number of days a week. It is kept only in this browser.',
    steps: [
      'Type a habit, choose how often, and press Add.',
      'Press the round button on a day you did it.',
      'Open the month to see the whole picture, or to tick a day you forgot.',
    ],
    questions: [
      {
        q: 'Is my streak broken if I have not ticked today?',
        a: 'Not until the day is over. A streak counts up to yesterday, and grows once you tick today.',
      },
      {
        q: 'How is a streak counted for three days a week?',
        a: 'In weeks. Every week from Sunday to Saturday with at least three ticked days adds one.',
      },
      {
        q: 'Can I keep the same habits on two devices?',
        a: 'Save a backup file on one and open it on the other. The ticked days of both are added together.',
      },
    ],
  },
  random: {
    about:
      'Spin a wheel of names, split a group into teams, roll dice, flip a coin or draw random numbers, names and colours. Every entry has the same chance unless you give it more, using the secure random source in your browser.',
    steps: [
      'Choose Wheel, Teams, Dice & coins, Numbers, Names or Colours.',
      'For the wheel, type or paste one entry on each line. A single line is split at its commas.',
      'Press Spin. You can remove each winner before the next spin.',
    ],
    questions: [
      {
        q: 'Can one name have a better chance?',
        a: 'Yes. Write * 3 after it for three chances instead of one. Its slice gets three times as wide, so everybody can see it.',
      },
      {
        q: 'Will my list be here next time?',
        a: 'Yes, in this browser. To keep several, open My wheels under the list and save each under a name.',
      },
      {
        q: 'Can it draw from millions of numbers?',
        a: 'Yes. Choose Numbers and type any whole numbers for the first and the last. It draws up to 1,000 at a time, with or without repeats.',
      },
    ],
  },
  numwords: {
    about:
      'Write an amount in words for a cheque or an invoice, using lakh and crore or million and billion. It handles rupees, dollars, euros, pounds and dirhams, with paise or cents.',
    steps: [
      'Type the amount and choose the currency.',
      'Choose the Indian or the international scale.',
      'Copy the words, with or without “only” at the end.',
    ],
  },
  health: {
    about:
      'Work out BMI, daily calories with a protein, carbohydrate and fat split, body fat from a tape measure, ideal weight, heart-rate zones, running pace, a pregnancy due date and blood alcohol. They share one set of measurements and are planning figures, not medical advice.',
    steps: [
      'Choose a calculator, then metric or imperial units.',
      'Fill in every box it shows. The height, weight and age you type carry over to the others.',
      'Read the result as a rough guide, and never use the alcohol estimate to decide whether to drive.',
    ],
  },
  cycle: {
    about:
      'Estimate your next period, your ovulation day and your fertile days from the first day of recent periods. It is an estimate, not birth control. Your dates stay in your browser, and only if you ask it to remember them.',
    steps: [
      'Choose the first day of your last period. Add earlier ones if you know them.',
      'Set how many days apart your periods come, or let your own dates work it out.',
      'Read the next dates and look ahead in the calendar.',
    ],
  },
  trip: {
    about:
      'Estimate what a drive will cost from the distance, your mileage and the fuel price, add tolls and parking, and divide the total between everyone in the car.',
    steps: [
      'Enter the distance, mileage and fuel price. Tick return journey if you are driving back.',
      'Add other costs, such as tolls and parking.',
      'Set how many people are sharing and copy the breakdown.',
    ],
  },
  exchange: {
    about:
      'Convert money between more than 150 currencies. Type the rate your bank or card gives you, and the answer matches what you will really pay. Or press a button to fetch the latest reference rate. The rate you last used for each pair is kept on your device, with its date.',
    steps: [
      'Type the amount and choose the two currencies. You can search by name, code or country.',
      'Type the rate from your bank or card, or press “Fetch the latest rate”.',
      'Read the converted amount, or swap the two currencies.',
    ],
  },
  totp: {
    about:
      'Show the codes that sites ask for when you sign in with two-step verification. Add an account with its QR code, an otpauth link or a setup key. Codes of six, seven or eight digits work, and so do accounts with another time or algorithm. The secret keys are stored only in this browser. Set a passphrase to encrypt them, so that nobody else at the computer can see your codes. A backup file holds them only when you give it a password or choose to put them in.',
    steps: [
      'On the site you are protecting, choose to set up an authenticator app.',
      'Scan its QR code here with the camera, choose or paste a picture of it, or type the setup key.',
      'Type the current code back into the site before it changes.',
    ],
    questions: [
      {
        q: 'Can I bring my accounts from Google Authenticator?',
        a: 'Yes. Choose “Transfer accounts” there and scan the QR code it shows. When it shows more than one, scan them all.',
      },
      {
        q: 'Why does a site refuse my code?',
        a: 'Most often the clock of the device is wrong, so let it set itself. Otherwise press Edit beside the account and compare the digits, the time and the algorithm with the setup page of the site.',
      },
    ],
  },
  weeks: {
    about:
      'See a ninety-year life as a grid, one square for each week, with the weeks already lived filled in from a birth date.',
    steps: [
      'Enter a birth date.',
      'Read how many weeks have passed and how old that makes you.',
      'Each row is one year and each square is one week.',
    ],
  },
  month: {
    about:
      'A calendar for any month or year, with the public holidays of ten countries, days of your own and week numbers. Print it, or save it as an A4 PDF to write on.',
    steps: [
      'Choose Month or Year, and use the arrows or the boxes to go to another one.',
      'Under it, choose whose holidays to show and the day your week starts on. Type birthdays and other days of your own.',
      'Press Print, or Save as PDF. PDF of all 12 months gives each month a page.',
    ],
    questions: [
      {
        q: 'Which holidays does it know?',
        a: 'India, the United States, England and Wales, Scotland, Northern Ireland, Ireland, Canada, Australia, New Zealand, Singapore, Germany and France, and the days banks close across the euro area. States and regions often add days of their own, which you can type in.',
      },
      {
        q: 'Why are some holidays missing in later years?',
        a: 'Holidays such as Eid and Diwali are named by the government year by year. The page says up to which year its list is complete.',
      },
      {
        q: 'How are the weeks numbered?',
        a: 'When the week starts on Monday, by ISO 8601, as in Europe. Otherwise week 1 is the week with 1 January, as in the United States.',
      },
    ],
  },
  aim: {
    about:
      'Carry the same mouse feel from one shooter to another. It works out your eDPI, how many centimetres a full turn takes, and the matching sensitivity in the other game.',
    steps: [
      'Enter your mouse DPI and your sensitivity in the game you play now.',
      'Choose that game and the one you are moving to.',
      'Type the matching sensitivity into the new game.',
    ],
  },
  figures: {
    about: 'Work out a grade point average on a 4.0 scale, weighted by the credits of each course.',
    steps: [
      'Add each course with its credits and grade.',
      'Remove any course you do not want to count.',
      'Read the average on the right, or below on a phone.',
    ],
  },
  ratio: {
    about:
      'Find the shape of a picture, video or screen, such as 16:9, and work out the matching height when you change the width.',
    steps: [
      'Type a width and a height, or press a common shape.',
      'Read the ratio in its simplest form.',
      'Type a new width or height, and the other side follows.',
    ],
  },
  numbers: {
    about:
      'A set of number calculators: Roman numerals, common factors and multiples, prime factors, quadratic equations, combinations, fractions, percentiles, statistics for a list, and simple geometry.',
    steps: [
      'Choose a calculator from the list.',
      'Type your numbers in the fields it shows.',
      'Read the answer below. It changes as you type.',
    ],
  },
  workshop: {
    about:
      'Everyday sums for shopping, saving and building: tips, price per unit, margins, savings goals, paint, tiles, concrete, stairs, freight weight, and recipes scaled to more or fewer people.',
    steps: [
      'Choose the sum you need, such as Tiles or Tip and split.',
      'Fill in your measurements or prices.',
      'Copy the result, and round up when you buy materials.',
    ],
    questions: [
      {
        q: 'Which amounts can the recipe scaler read?',
        a: '1 1/2, ½, 1½, 0.5, 2-3 and 1,000, at the start of a line or after the name, as in “Flour: 200 g”. “2 cups (240 g)” is scaled twice, but the 400 g in “2 cans (400 g)” stays, because it is the size of one can. Lines with a number that was left alone are listed under the result.',
      },
    ],
  },
  dates: {
    about:
      'Answer date questions: the ISO week number, the day of the year, whether a year is a leap year, the time between two dates, and how to write a date or duration in ISO 8601.',
    steps: ['Choose what you want to work out.', 'Pick or type the date.', 'Copy the answer in the format you need.'],
  },
  marketing: {
    about:
      'Work out the numbers behind a campaign: ROAS, CTR, CPM, CPC, cost per lead, funnel drop-off, commission slabs, growth and customer lifetime value.',
    steps: [
      'Choose Ad metrics, Funnel, Commission, Growth or LTV.',
      'Enter any two values in a row and leave the one you want blank.',
      'Read the missing figure, in the currency you chose.',
    ],
  },
  salary: {
    about:
      'See what a CTC in India leaves in your hand each month after PF and tax, work out gratuity, turn an hourly wage into a yearly one or back, set a freelance rate, or find what an appliance costs to run.',
    steps: [
      'Choose what to work out: pay converter, in-hand from CTC, gratuity, freelance rate or electricity cost.',
      'Fill in the amounts. Anything you do not know can stay as it is.',
      'Read the result, and open the table to see how it adds up.',
    ],
  },

  // --- Data ----------------------------------------------------------------
  table: {
    about:
      'Open a CSV, TSV, JSON or Excel file as a table you can sort, filter, edit and clean. Remove duplicate rows, empty rows and stray spaces, then save it in another format.',
    steps: [
      'Drop a file. The separator is detected for you.',
      'Click a column to sort it, or type in the filter box to narrow the rows.',
      'Download CSV, Excel, JSON or Markdown.',
    ],
  },
  chart: {
    about:
      'Turn rows of data into a bar, grouped, line, area, scatter, pie or donut chart, ready for a document or a slide.',
    steps: [
      'Drop a CSV, JSON or Excel file, or edit the sample data.',
      'Choose the chart type, the label column and the value column.',
      'Download an SVG or a PNG.',
    ],
  },
  archive: {
    about:
      'Pack files and whole folders into a ZIP, with a password if you like, or open a ZIP, RAR, 7z or TAR and take out just the files you want. Photos, PDFs and videos are already compressed, so a ZIP will not make them much smaller.',
    steps: [
      'Choose to make an archive or open one.',
      'Drop your files or folders, or drop the archive.',
      'Name it and download, or look at the files inside and save the ones you need.',
    ],
  },
  rename: {
    about:
      'Give many files new names from one pattern, with numbers, dates and the original name. You see every new name before anything changes.',
    steps: [
      'Drop the files, or choose a folder if your browser allows it.',
      'Write a pattern with parts such as {name}, {n} and {date}.',
      'Check the preview, then download the renamed copies as a ZIP.',
    ],
  },
  sheetsplit: {
    about:
      'Cut a long CSV or Excel sheet into smaller files with a set number of rows each. The header row can be repeated in every part. Excel files are read from the first sheet.',
    steps: [
      'Drop a CSV or .xlsx file.',
      'Set how many rows each part should have.',
      'Download the parts as CSV or Excel.',
    ],
  },
  lists: {
    about:
      'Compare two lists to see what is missing, shared or repeated. You can also add text to each line, number it, or arrange a list in columns.',
    steps: [
      'Choose what to do, such as “In A, not in B” or “Duplicates only”.',
      'Paste one item on each line.',
      'Copy the result.',
    ],
  },
  profile: {
    about:
      'Get to know a CSV or Excel sheet before you use it. For each column you see the type, how many cells are filled, the lowest, highest and middle values, common entries and likely outliers.',
    steps: [
      'Drop a file or paste the data.',
      'Look down the columns for gaps, mixed types and odd values.',
      'Download the report as JSON or Markdown.',
    ],
  },
  csvkit: {
    about:
      'Fix a CSV that will not open properly. Change the separator, split or merge columns, find broken rows, and tidy spaces, quotes and line endings.',
    steps: [
      'Drop a CSV or TSV file, or paste it.',
      'Choose a task: Delimiter, Split column, Merge columns, Validate or Tidy.',
      'Check the preview and save the result. Add the BOM if Excel shows accents wrongly.',
    ],
  },
  filecheck: {
    about:
      'Find files that are exact copies of each other, check whether two files are the same byte by byte, or see what takes up the space in a folder.',
    steps: [
      'Choose Duplicates, Compare two files or Folder overview.',
      'Drop the files or choose a folder.',
      'Review the groups. Nothing is deleted for you.',
    ],
  },

  // --- Design --------------------------------------------------------------
  gradient: {
    about:
      'Design a linear, radial, conic or mesh gradient by eye. Copy the CSS, or save it as an SVG or a PNG of any size, such as a phone or computer wallpaper.',
    steps: [
      'Choose the gradient type.',
      'Pick or type each colour, and set its place and opacity.',
      'Copy the CSS, or choose a size and download a PNG or SVG.',
    ],
  },
  css: {
    about:
      'Build common pieces of CSS with sliders instead of guesswork: shadows, corner radius, clip-path, easing curves, glass effects, patterns, loaders, switches and buttons.',
    steps: [
      'Choose a generator, such as Box shadow or Clip path.',
      'Move the sliders and watch the preview.',
      'Copy the CSS into your project.',
    ],
  },
  tailwind: {
    about:
      'Type your brand colour and get a full scale around it, from 50 to 950. Your colour stays exactly as it is, at the step nearest to it. Take the scales to Tailwind v4 or v3, shadcn/ui, plain CSS or SCSS.',
    steps: [
      'Type or pick your colour. The other ten steps are made around it.',
      'Add more colours, and press any step to copy its hex code.',
      'Look at the contrast table to see which steps can be read on which.',
      'Choose a format, then copy it or download the file.',
    ],
  },
  contrast: {
    about:
      'Check whether text, icons and borders are easy to see on their background. It gives the WCAG 2 contrast ratio for one pair of colours, or for every pair in a palette you paste.',
    steps: [
      'Enter two colours as hex, rgb(), hsl() or oklch(), or pick them from a screenshot.',
      'Read the ratio. Normal text needs 4.5 to 1, and large text, icons and borders need 3 to 1.',
      'For many colours at once, choose A whole palette and paste the list.',
    ],
  },
  picker: {
    about:
      'Find the exact colour of any pixel in a picture, and copy it as hex, RGB, HSL or OKLCH. In some browsers you can also pick from anywhere on your screen.',
    steps: ['Drop a picture or a screenshot.', 'Click the pixel you want.', 'Copy the colour in the format you need.'],
  },
  diagram: {
    about:
      'Draw flowcharts, sequence diagrams, Gantt charts and pie charts by writing short Mermaid text. The picture updates as you type.',
    steps: [
      'Start from a flowchart, sequence, Gantt or pie sample.',
      'Edit the text on the page.',
      'Download an SVG or a PNG.',
    ],
  },
  sitepreview: {
    about:
      'Try a palette and a pair of fonts on a small website, in light and dark, before you build anything. Places that are hard to read get a number, and a colour that fixes them.',
    steps: [
      'Type or paste your colours, or send them from Image palette or Tailwind theme builder.',
      'Look at the light and the dark page, and follow the numbers to weak spots.',
      'Choose fonts, or open a font file of your own.',
      'Copy the CSS.',
    ],
  },
  vision: {
    about:
      'See your colours the way people with colour blindness see them. It simulates the four main types on a palette or a screenshot, and points out pairs that become hard to tell apart.',
    steps: [
      'Choose a type, such as deuteranopia.',
      'Enter your palette or drop a screenshot.',
      'Change any pair that looks the same, or add a label or a shape.',
    ],
  },
  mix: {
    about:
      'Get colour palettes that hang together, from one press to the next. Lock what you like, choose how the colours relate, keep your favourites under a name and take them away as CSS, SCSS, Tailwind, JSON or a picture. Mix and shades blends two colours in even steps.',
    steps: [
      'Press New colours, or the space bar, until you see something you like.',
      'Lock the colours to keep and go on, or press the pencil to type your own.',
      'Pick a rule, such as Opposites or One colour, light to dark.',
      'Copy the code, or download the palette.',
    ],
  },
  pairs: {
    about:
      'Try heading and body font pairs that use fonts already on most computers, so your page has nothing extra to download.',
    steps: ['Choose a pair, such as Editorial or Product.', 'Read the sample text.', 'Copy the CSS.'],
  },
  shapes: {
    about:
      'Draw layered waves, peaks and blobs that fill any size, from a website divider to a wallpaper, plus single blobs, repeating patterns and placeholder boxes. Everything is clean SVG, and can be saved as a PNG too.',
    steps: [
      'Choose a shape, a size and two colours. The layers between them are blended.',
      'Press Another one until you like it, and set the layers, the height and how uneven it is.',
      'Copy the SVG or CSS, or download the file.',
    ],
  },
  craft: {
    about:
      'Plan fuse beads, cross-stitch, brick mosaics, pixel art, paint by numbers and string art, with a count of what you need in each colour. It also maps circles, spheres and domes for block building.',
    steps: [
      'Choose the kind of pattern.',
      'Pick a colour and fill in the grid, or set the size of the shape.',
      'Download the pattern as a PNG and buy from the colour count.',
    ],
  },
  ink: {
    about:
      'Convert a colour between hex, RGB, HSL and CMYK. The CMYK figures are a simple estimate, so ask your printer for a proof when the exact ink colour matters.',
    steps: ['Pick a colour or type a hex code.', 'Read it in each format.', 'Or type CMYK percentages to get the hex.'],
  },
  palette: {
    about:
      'Pull the main colours out of a photo and copy them as CSS, Tailwind or JSON. It is a quick way to match a design to a picture.',
    steps: ['Drop or paste a picture.', 'Choose how many colours you want.', 'Copy the palette in the format you use.'],
  },
  placeholder: {
    about:
      'Make placeholder images at any size, plus noise, repeating patterns and gradient wallpapers, saved as PNG, JPEG, WebP or SVG.',
    steps: [
      'Choose Placeholder, Noise, Pattern or Wallpaper.',
      'Set the width and height, or choose a preset such as Full HD.',
      'Pick the colours and label, then save.',
    ],
  },
  svgtools: {
    about:
      'Make an SVG smaller by removing comments, editor data and needless decimals, with a before and after preview. The inspector lists anything risky in the file, such as scripts.',
    steps: [
      'Drop an SVG or paste its markup.',
      'Switch each clean-up step on or off and compare the two previews.',
      'Download or copy the smaller file.',
    ],
  },
  fontview: {
    about:
      'Open a font file without installing it. See a preview at different sizes, the characters it contains, and its name, maker and licence details.',
    steps: [
      'Drop a TTF, OTF, WOFF or WOFF2 file.',
      'Type your own text to preview it.',
      'Look through the characters and details. WOFF2 files show a preview only.',
    ],
  },
  layout: {
    about:
      'Turn viewport units into pixels and back, snap sizes to an 8px grid, split a length by the golden ratio, and build a spacing scale for a design system.',
    steps: [
      'Choose a calculator.',
      'Enter your value and pick a screen size.',
      'Copy the numbers into your CSS or design file.',
    ],
  },

  // --- Developer -----------------------------------------------------------
  json: {
    about:
      'Format, check and shrink JSON. If something is wrong, you get the exact line and column. It can also sort keys, convert to and from XML, and write TypeScript or Zod types from a sample.',
    steps: [
      'Paste your JSON or load the sample.',
      'Press Format for a readable layout, or Minify for the smallest one.',
      'Copy the output or download it as a .json file.',
    ],
  },
  jsonquery: {
    about:
      'Pull just the parts you need out of a big JSON file with a short JSONPath, such as $.store.book[*].title. Filters such as price < 10 work too.',
    steps: ['Paste your JSON.', 'Type a path, or start from an example.', 'Copy the matches.'],
  },
  diff: {
    about:
      'Compare two pieces of text or code line by line and see what was added, removed or changed. JSON can be tidied first, so only real changes show.',
    steps: [
      'Paste the old text on the left and the new text on the right, or drop two files.',
      'Read the marked lines below.',
      'Download the changes as a unified diff if you need a patch file.',
    ],
  },
  encode: {
    about:
      'Encode and decode Base64, URLs and HTML entities, read or sign a JWT, make SHA hashes, and lock text with AES.',
    steps: [
      'Choose the format at the top.',
      'Paste text, or drop a file to turn it into Base64.',
      'Press Encode or Decode and copy the result.',
    ],
  },
  regex: {
    about:
      'Test a regular expression against your own text and see each match and capture group. It uses the JavaScript engine in your browser, so the result is the same as in your code.',
    steps: [
      'Type a pattern, or insert a common one such as an email address.',
      'Paste the text to search.',
      'Check the matches, then try a replacement.',
    ],
  },
  checksum: {
    about:
      'Get the SHA-256, SHA-1, SHA-384, SHA-512 or CRC-32 of a file, and check a download against the value its publisher lists.',
    steps: [
      'Drop one or more files.',
      'Choose the algorithm the publisher used.',
      'Paste the expected value to see whether it matches.',
    ],
  },
  hex: {
    about:
      'Look at the raw bytes of a file in hex and text, and see what type it really is from its first bytes. It shows the first 64 KB, so large files open quickly.',
    steps: ['Drop any file.', 'Choose 8 or 16 bytes in a row.', 'Compare the type it reports with the file extension.'],
  },
  config: {
    about:
      'Convert settings files between JSON, YAML and TOML. The format of a dropped file is detected for you, and errors are shown when it cannot be read.',
    steps: [
      'Drop a file or paste the text.',
      'Choose the format to convert to.',
      'Copy the output or download the new file.',
    ],
  },
  cron: {
    about:
      'Build a cron schedule and read it back in plain English, with a list of the next times it will run in your own time zone.',
    steps: [
      'Start from a common schedule, such as weekdays at 09:00.',
      'Change the minute, hour, day, month or weekday.',
      'Check the next runs, then copy the expression.',
    ],
  },
  base: {
    about:
      'Convert whole numbers between binary, octal, decimal and hex, flip single bits, and try AND, OR, XOR and shifts. It can also split an IPv4 address into its network and hosts.',
    steps: [
      'Type a number and say which base it is in.',
      'Read it in the other bases, or click a bit to flip it.',
      'Choose an operation to combine it with a second number.',
    ],
  },
  sort: {
    about:
      'Watch bubble sort work through your own numbers one comparison at a time. It is made for learning and teaching, not for sorting long lists.',
    steps: [
      'Type a few numbers, separated by spaces or commas.',
      'Press Play, or Step to go one comparison at a time.',
      'Watch the highlighted pair swap when it is out of order.',
    ],
  },
  tree: {
    about:
      'Read JSON as rows you can open and close, which is easier than scrolling through brackets when the data is deeply nested.',
    steps: ['Paste your JSON.', 'Open the branches you want to read.', 'Expand or collapse everything with one press.'],
  },
  sample: {
    about:
      'Get a made-up JSON object or a random IPv4 address to use as filler while you test. An address may belong to a real network, so use it only as a placeholder.',
    steps: ['Open the page to see a sample.', 'Press Another for a different one.', 'Copy it.'],
  },
  har: {
    about:
      'Read a HAR file, the network log a browser can export, and blank the cookies, authorization headers and tokens inside it before you send it to a support team.',
    steps: [
      'Drop a .har file.',
      'Look through the requests, with their status, time and address.',
      'Choose Clean secrets and save the safer copy.',
    ],
  },
  cipher: {
    about:
      'Encrypt or decrypt text with DES, or make a RIPEMD-160 hash. DES is old and weak, so use it only to work with an old system, never to protect something that matters.',
    steps: ['Choose encrypt, decrypt or hash.', 'Type the text and a password of up to 8 bytes.', 'Copy the result.'],
  },
  seo: {
    about:
      'Write a robots.txt file, a canonical tag, a sitemap from a list of addresses, and JSON-LD, and check whether your page title will fit in a search result.',
    steps: ['Choose what you need to make.', 'Fill in your addresses and text.', 'Copy the result into your site.'],
  },
  codes: {
    about:
      'Morse code, ROT13, Caesar, Vigenère and other simple ciphers, Base32, Base58, binary and code points, gzip and HMAC, the parts of a web address, and quick checks such as ISBN, card numbers and HTTP status codes. The ciphers are for puzzles and learning, not for keeping secrets.',
    steps: ['Choose a code from the list.', 'Type or paste your input.', 'Copy the result, or press Swap to go back.'],
  },
  request: {
    about:
      'Turn a curl command into JavaScript fetch, Axios, Node, Python, HTTPie, wget or PHP code, or build a request from scratch and get the curl command. The request itself is never sent.',
    steps: ['Paste a curl command, or fill in a request.', 'Choose the language you want.', 'Copy the code.'],
  },
  jsonkit: {
    about:
      'Write a JSON Schema from sample data, flatten nested JSON into single keys, escape a string, and compare two JSON files while ignoring the order of keys.',
    steps: [
      'Choose Schema, Flatten, Escape or Semantic diff.',
      'Paste one or more samples.',
      'Check the result, then copy or download it.',
    ],
  },
  sqlgen: {
    about:
      'Turn a CSV or a JSON list into INSERT statements for PostgreSQL, MySQL, SQLite or SQL Server, with a matching CREATE TABLE. It can also make a list for an IN clause.',
    steps: [
      'Paste your data, with a header row if it is CSV.',
      'Choose the database and name the table.',
      'Check the guessed column types, then copy or download the SQL.',
    ],
  },
  mock: {
    about:
      'Make up realistic test data, such as users, orders or products, with the fields you choose. Save it as JSON, CSV, SQL or TypeScript. The people and numbers are not real.',
    steps: [
      'Start from Users, Orders or Products.',
      'Add, remove or reorder the fields.',
      'Set how many rows you want and copy the result.',
    ],
  },
  network: {
    about:
      'Work out the network, broadcast address, mask and usable hosts of an IPv4 or IPv6 block. Turn a range into CIDR blocks, or split a block into smaller ones.',
    steps: [
      'Choose IPv4, IPv6, Range to CIDR, Splitter or Converter.',
      'Type an address with its prefix, such as 192.168.1.10/24.',
      'Read the details, with the network bits marked in binary.',
    ],
  },
  keys: {
    about:
      'Make an Ed25519, ECDSA or RSA key pair in PEM or OpenSSH format. Keys are never stored, so save them before you close the tab. For a production server, make the key on the server itself.',
    steps: [
      'Choose the algorithm. Ed25519 suits most SSH use.',
      'Add a comment, such as you@laptop, and make the pair.',
      'Save the private key somewhere safe and share only the public one.',
    ],
  },
  encryptfile: {
    about:
      'Lock any file with a password using AES-256, or open a file you locked earlier. The original name is hidden as well. A forgotten password cannot be recovered.',
    steps: [
      'Choose Encrypt and drop your files.',
      'Type a strong password twice.',
      'Download the .enc file. Choose Decrypt on this page to open it again.',
    ],
  },
  codeimage: {
    about:
      'Turn a piece of code into a clean picture with coloured syntax, a window frame and a background, for slides, documents and posts.',
    steps: [
      'Paste your code. The language is detected.',
      'Choose a theme, and highlight lines if you want to point at something.',
      'Save a PNG or SVG, or copy the picture.',
    ],
  },
  git: {
    about:
      'Put together a .gitignore for your language, system and editor, write a clear commit message, name a branch, or work out the next version number.',
    steps: [
      'Choose a helper.',
      'Tick what your project uses, or fill in the details.',
      'Copy the text or download the .gitignore.',
    ],
  },
  reference: {
    about:
      'Look up Git commands, HTTP headers, MIME types and ASCII codes in one searchable page, and see what your browser says about itself.',
    steps: ['Choose a reference.', 'Type part of a name to filter it.', 'Copy an example.'],
  },
  playground: {
    about:
      'Write HTML, CSS and JavaScript and see the result beside it, with a console for messages and errors. Your draft is kept in this browser. “Look at HTML safely” shows an email or a saved page without running it, and without telling its sender.',
    steps: [
      'To run code, start from an example and edit the three panels. The result can update as you type.',
      'To look at an email or a page, choose “Look at HTML safely” and paste its HTML. Pictures from other sites stay blocked until you load them.',
      'Download it as one HTML file.',
    ],
  },
  codeformat: {
    about:
      'Lay out SQL, CSS, HTML or JavaScript so that it is easy to read, or minify CSS, HTML and JavaScript so that a page loads faster. The code is read by a real parser, so what it means stays the same.',
    steps: [
      'Paste your code or drop a file.',
      'Choose the language, then press Format or Minify.',
      'Copy the result, or download it.',
    ],
  },

  // --- Diagnostics ---------------------------------------------------------
  soundmeter: {
    about:
      'See roughly how loud a room is, using your microphone. A browser cannot know how sensitive your microphone is, so use it to compare sounds, not for safety or legal readings.',
    steps: [
      'Press Start listening and allow the microphone.',
      'Watch the level and compare it with the reference list.',
      'If you have a real meter, use the slider to match this one to it.',
    ],
  },
  diagnose: {
    about:
      'Check that every key, mouse button, touch area, game controller, screen pixel and speaker works. It also finds keys and buttons that fire twice, and how many keys register at once. It is handy before you buy a used laptop or phone, or return a faulty keyboard.',
    steps: [
      'Choose what to check, such as Keyboard, Touch or Screen.',
      'Press each key or button, or draw over the whole screen, and watch it light up.',
      'A key that stays lit after you let go is sticking, and a square that stays empty after several tries is a dead spot.',
    ],
  },
  sensors: {
    about:
      'Test your webcam or your microphone on its own before a call, or see whether a controller stick drifts when you are not touching it. Nothing is recorded.',
    steps: [
      'Choose Camera, Microphone or Stick drift.',
      'Press Start and allow access when the browser asks. If you have several, pick which one to test.',
      'Check the picture and its size, watch the level bar move as you speak, or read how far a stick rests from the centre.',
    ],
  },

  // --- Documents -----------------------------------------------------------
  markdown: {
    about:
      'Turn Markdown into a well set PDF, with headings, tables, code, task lists, pictures and emoji. Choose a style, a paper size and margins, and see each page before you save.',
    steps: [
      'Paste Markdown or open a .md file.',
      'Pick a style such as GitHub or Academic, and set the paper size.',
      'Press Download PDF, or print it.',
    ],
  },
  pdf: {
    about:
      'Add text, drawings, highlights and a signature to a PDF, cover parts of a page, and move, turn or delete pages. The new file is built on your device.',
    steps: [
      'Drop a PDF.',
      'Choose a tool and work directly on the page.',
      'Reorder or remove pages, then download the finished file.',
    ],
  },
  compare: {
    about:
      'See which pages and which words changed between two versions of a PDF. Pages are matched by what is on them, so an added page does not upset the rest. It is useful for contracts and drafts.',
    steps: [
      'Drop both PDFs. The first is treated as the original.',
      'Press Compare.',
      'Go through the changed pages, or switch to the changed words. The report puts both in a PDF.',
    ],
  },
  pages: {
    about:
      'See every page of your PDFs, then join them, take pages out, split a file, turn pages or trim the edges. Photos can be joined in too.',
    steps: [
      'Drop your PDFs and choose what to do.',
      'Tick, drag or turn the pages, or type page numbers such as 1-3, 5.',
      'Press the button for the job and save the new file.',
    ],
  },
  'image-pdf': {
    about:
      'Put photos, scans, screenshots and whole PDFs into one PDF. You can also scan paper with the camera: the edges are found and the page is made flat. Phone photos are turned the right way up for you.',
    steps: [
      'Drop your pictures and PDFs, paste them, or scan paper with the camera.',
      'Drag them into order and rotate any that are sideways.',
      'Choose the page size, the margins and how many go on a page, then save the PDF.',
    ],
  },
  'pdf-images': {
    about:
      'Save the pages of a PDF as JPG, PNG, WebP, TIFF or SVG pictures, at the sharpness you choose. Do every page or only a few, in one PDF or in many at once, or put the pages under each other in one long picture. A PDF with a password works if you know the password.',
    steps: [
      'Drop one PDF or several.',
      'Choose the pages, the picture format and the sharpness.',
      'Download one picture, or all of them together in a ZIP.',
    ],
  },
  ocr: {
    about:
      'Read the printed text in scanned PDFs, photos and screenshots so you can copy and edit it, or make the PDF searchable. It knows Hindi, English and 14 more languages, and puts pages that lie sideways or lean straight. Handwriting is unreliable. The reading engine is downloaded the first time you use it.',
    steps: [
      'Drop PDFs or pictures and choose the language on the page.',
      'Allow the one-time download of the reading engine.',
      'Check the text against the picture, then copy it or save it as text, Word or a searchable PDF.',
    ],
  },
  forms: {
    about:
      'Fill in a PDF form on its own pages, in any language, and save the completed copy. A sheet of answers can fill one copy for each line. You can also make a form: put fields on a scan, on any other PDF, or on a blank page. Forms made only for Adobe Reader (XFA) cannot be filled.',
    steps: [
      'Drop a PDF with fields, or choose “Make a form” to add them yourself.',
      'Type in the fields on the page, or go through them as a list.',
      'Look at any answer that does not fit, then download.',
    ],
  },
  office: {
    about:
      'Convert Word, PowerPoint, Excel, OpenDocument, EPUB, e-mail, Markdown, HTML and text files to PDF or Word. A Word file can become clean text or keep its own look, and each slide gets a page.',
    steps: [
      'Drop one or more files, such as .docx, .pptx, .xlsx, .odt, .epub or .eml.',
      'Choose the look and the page, and check the preview.',
      'Download it, and read it through before you send it on.',
    ],
  },
  'doc-image': {
    about:
      'Turn a Word document into PNG or JPG pages, one long picture, or a PDF that looks the same. Fonts, colours, tables, pictures, headers and footers are kept.',
    steps: [
      'Drop a .docx file. Markdown, HTML, text and spreadsheets work too.',
      'Choose pages, one long picture or a PDF.',
      'Pick the quality and download.',
    ],
  },
  'pdf-text': {
    about:
      'Get the words out of a PDF as a Word file, Markdown, HTML or plain text. Headings, paragraphs and lists are rebuilt, but pictures and the exact layout are not. A scan has no text to lift, so use OCR for that.',
    steps: [
      'Drop a PDF that has text you can select.',
      'Choose how headings, page breaks and repeated headers are handled.',
      'Copy the text or download it as a Word file.',
    ],
  },
  paper: {
    about: 'Print graph paper, dot paper or lined paper, or turn typed text into a page of handwriting on ruled lines.',
    steps: [
      'Choose Handwriting or Graph.',
      'Type your text, or pick the kind of grid.',
      'Download the page and print it at full size.',
    ],
  },
  stamp: {
    about:
      'Add a watermark, a logo, page numbers, Bates numbers, a header or a footer to a PDF. The marks go over the pages, so the original text can still be selected. A watermark is a visible mark, not a lock.',
    steps: [
      'Drop a PDF.',
      'Set the watermark text, or the style and position of the page numbers.',
      'Choose which pages to mark, then apply and download.',
    ],
  },
  shrink: {
    about:
      'Make a PDF small enough for an upload limit. It makes the pictures inside smaller and keeps the text as text. Scans that must get smaller still can have whole pages turned into pictures.',
    steps: [
      'Drop a PDF.',
      'Choose the size you need to get under, such as 200 KB.',
      'Compare a page before and after, then save.',
    ],
  },
  mdtable: {
    about:
      'Edit a Markdown table in a grid and let the pipes and dashes be written for you. You can paste an existing Markdown table or CSV to start.',
    steps: [
      'Paste a table, or type into the cells.',
      'Add rows and columns, and set how each column lines up.',
      'Copy the Markdown, or download a .md file.',
    ],
  },
  invoice: {
    about:
      'Fill in an invoice with line items, a discount and tax, and save it as a PDF. Totals are worked out as you type, and your draft stays in this browser.',
    steps: [
      'Enter your details, your customer and the dates.',
      'Add a line for each item, with its quantity and rate.',
      'Set the tax and any discount, then download the PDF.',
    ],
  },
  docgap: {
    about:
      'Paper jobs in one place: tracing sheets for handwriting practice, a scanned look for a page, booklet page order, a comic reader, MHTML to PDF, and PDF details.',
    steps: [
      'Choose a mode, such as PDF booklet or Comic reader.',
      'Drop your file or type your text.',
      'Download the result.',
    ],
  },
  stationery: {
    about:
      'Fill in a plain template for a resume, an email signature, a business card, a bill of sale or a short agreement. You write the words; nothing is made up for you.',
    steps: [
      'Choose a template.',
      'Fill in the fields and watch the preview.',
      'Copy the text or download it. Ask a lawyer to check any legal wording.',
    ],
  },
  letters: {
    about:
      'Start from a ready letter for leave, resignation, a job offer, a bonafide certificate, a salary slip or a quotation, and change it to suit you.',
    steps: [
      'Choose the kind of letter.',
      'Fill in the names, dates and reason.',
      'Read it through, then copy the text or print it.',
    ],
  },
  pdflock: {
    about:
      'Put a password on a PDF, change it, or remove it when you know it. You can also ask readers not to print, copy or edit. It uses AES-256, the strongest lock a PDF can have, and it does not crack passwords.',
    steps: [
      'Drop a PDF and choose Protect, Change, Remove or Restrict.',
      'Type the password twice and set what readers may do.',
      'Download the new file and test the password before you delete the old one.',
    ],
  },
  signrequest: {
    about:
      'Ask other people to sign a PDF without a signing service. You mark where each person should sign, and the request travels inside the file, which you send yourself. They open it here, sign, and send it back with a record page at the end.',
    steps: [
      'Choose your PDF and write the name of each person who should sign.',
      'Turn to the right page, add a box for a signature, a name or a date, and drag it into place.',
      'Save the request and send the file by email or chat.',
    ],
  },
  pdfpages: {
    about:
      'Rearrange a PDF for printing: put several pages on one sheet or one page on several, cut wide sheets in half, take out blank pages, lay pages on a letterhead, combine the front and back of a scan, or change the page size and margins.',
    steps: [
      'Drop a PDF and choose a job, such as N-up or Interleave.',
      'Set the paper size and spacing.',
      'Make the new PDF. Text stays as text.',
    ],
  },
  textpdf: {
    about:
      'Turn plain text or HTML into a PDF with proper pages. Set the paper, margins, font, header and page numbers, and see the pages before you save. Text in any language stays text you can select.',
    steps: ['Paste text or open a .txt or HTML file.', 'Set the paper size, margins and font.', 'Download the PDF.'],
  },
  pdfview: {
    about:
      'Read a PDF in the browser, search it, copy words out of it, print it, and show it full screen like a set of slides. Links work, two fingers zoom, and the pages can be dark for reading at night.',
    steps: [
      'Drop a PDF.',
      'Scroll or jump to a page, or search for a word. Select words to copy them.',
      'Print or download it, or start the presentation to show one page at a time.',
    ],
  },
  pdfflatten: {
    about:
      'Make form answers, comments, highlights, drawings and signature pictures a fixed part of the page. They then print everywhere and cannot be moved or changed with a click. Text stays text.',
    steps: [
      'Drop one or more PDFs.',
      'Tick what to flatten. Comments can also be listed on a page at the end.',
      'Press the button and save the new PDF.',
    ],
  },
  pdfcolours: {
    about:
      'Take the colour out of a PDF, invert it for reading in the dark, or make faint text darker and grey paper whiter. Pages keep their sharp text unless you ask for pictures.',
    steps: [
      'Drop one or more PDFs.',
      'Choose Grayscale, Invert or Clearer and move the sliders while you watch the page.',
      'Pick the pages if you do not want all of them, then save the new PDF.',
    ],
  },
  pdfclean: {
    about:
      'See what a PDF carries besides its pages, and take it out before you share it: scripts, attached files, comments, links, the names and dates in its details, and hidden layers. What the pages show stays the same.',
    steps: [
      'Drop one or more PDFs and read what was found.',
      'Untick anything you want to keep.',
      'Clean the file and save the copy.',
    ],
  },
  pdfbookmarks: {
    about:
      'Bookmarks are the clickable contents list beside a PDF. Write them yourself, change the ones a file has, or let the page find the headings and make them for you. The pages are not touched.',
    steps: [
      'Drop a PDF.',
      'Add bookmarks, or press the button that finds the headings. Rename them, set the page, and move them under each other.',
      'Save the PDF.',
    ],
  },
  pdfrepair: {
    about:
      'When a PDF will not open, or opens with errors, this rebuilds it from the parts that can still be read. It tells you how many pages were saved and what is missing. Nothing can bring back data that is not in the file any more.',
    steps: [
      'Drop the damaged PDF.',
      'Press Repair and download, and save the new PDF.',
      'Read the list of what was wrong and what is missing.',
    ],
  },
  pdfa: {
    about:
      'PDF/A is the kind of PDF that courts, archives and some tenders ask for: everything needed to show it is inside the file. This checks a PDF against the main rules, and makes a PDF/A copy by adding fonts, a colour profile and the right labels.',
    steps: [
      'Drop a PDF and read what stands in the way.',
      'Choose PDF/A-2b, or PDF/A-1b if that is what was asked for.',
      'Convert it, check the list again and save.',
    ],
  },
  pdfsign: {
    about:
      'Sign a PDF with a certificate in a .p12 or .pfx file, so that anyone can see who signed it and that nothing was changed since. Or drop a signed PDF to check it. The certificate and its password stay on your device.',
    steps: [
      'Drop the PDF.',
      'To sign, add your certificate file, type its password and choose where the signature should show.',
      'Sign and save. To check a file, read the result for each signature.',
    ],
  },
  pdfinspect: {
    about:
      'Look inside a PDF: its version, page sizes, fonts, attached files and details, and which parts make it so large.',
    steps: [
      'Drop a PDF.',
      'Read the summary, then the fonts and attachments.',
      'Check the list of heavy parts before you try to make it smaller.',
    ],
  },
  bizdocs: {
    about:
      'Make receipts, quotations, purchase orders, proforma invoices, credit notes, packing slips and expense reports as PDFs, with your business details and running numbers saved on your device.',
    steps: [
      'Choose the document and fill in your business details once.',
      'Add the customer, the items and the payment.',
      'Download the PDF or print it. The next number is ready for you.',
    ],
  },

  // --- Games ---------------------------------------------------------------
  play: {
    about:
      'Four quick drills: reaction time, a five-light race start, clicks per second, and a slow breathing timer. Your best scores are kept on your device.',
    steps: [
      'Choose a drill.',
      'Wait for the signal, then press the space bar or tap.',
      'Do five tries to get a fair average.',
    ],
  },
  party: {
    about:
      'Make and print sheets for a party or a class: secret santa draws, number or word bingo, word searches, mazes and seating plans.',
    steps: [
      'Choose a sheet and type your names or words.',
      'Press Draw again until you like it.',
      'Print it, or pass the phone round for a secret draw.',
    ],
  },
  clock: {
    about:
      'A chess clock for a real board, with presets from bullet to classical, and increment, delay or Bronstein timing.',
    steps: [
      'Choose a time control or set your own.',
      'Place the phone between the players.',
      'Tap your own side when you finish a move.',
    ],
  },
  playroom: {
    about:
      'Tools and games for a room full of people: a name picker, a countdown, a scoreboard, dice, charades, an imposter game, brackets and races.',
    steps: [
      'Choose what you need from the list.',
      'Add the names, one on each line.',
      'Go full screen so everyone can see.',
    ],
  },
  snake: {
    about:
      'Steer the snake to the apples without hitting the walls or yourself. Each apple makes it longer, and it gets faster every five. You can also let the edges wrap around.',
    steps: [
      'Choose a speed.',
      'Steer with the arrow keys or WASD, or swipe on a phone.',
      'Leave yourself a way out before you turn into a tight space.',
    ],
  },
  blocks: {
    about:
      'Turn and drop falling pieces to fill rows. A full row clears, and four at once scores the most. The pieces speed up every ten lines.',
    steps: [
      'Move with the left and right arrows and rotate with the up arrow.',
      'Press Space to drop a piece at once, or C to hold it for later.',
      'Keep the stack flat, and leave one column open for the long piece.',
    ],
  },
  pong: {
    about:
      'Send the ball past the other paddle, against the computer or a friend on the same keyboard. Where the ball meets your paddle sets its angle.',
    steps: [
      'Choose the number of players and the score to play to.',
      'Move with the up and down arrows, the mouse, or a finger.',
      'Hit the ball near the end of the paddle for a steep shot.',
    ],
  },
  breakout: {
    about:
      'Bounce a ball off your paddle to clear a wall of bricks. Falling capsules can give you a wider paddle, extra balls, a slower ball or another life.',
    steps: [
      'Move the paddle with the mouse, a finger or the arrow keys.',
      'Press Space to launch the ball.',
      'Use the edge of the paddle to aim at the last bricks.',
    ],
  },
  mines: {
    about:
      'Open every square that does not hide a mine. A number tells you how many mines touch that square. The first square you open is always safe.',
    steps: [
      'Choose a level and open a square.',
      'Flag squares you are sure about with a right-click or flag mode.',
      'Click a number whose flags are complete to open the squares around it.',
    ],
  },
  slide: {
    about:
      'Slide all the tiles at once. When two equal numbers meet, they join into their sum. Keep going until you make the 2048 tile.',
    steps: [
      'Slide with the arrow keys, or swipe on a phone.',
      'Keep your biggest tile in one corner.',
      'Press U to undo the last move.',
    ],
  },
  memory: {
    about: 'Turn over two cards at a time and find every matching pair in as few moves as you can.',
    steps: [
      'Choose a grid size.',
      'Turn over two cards. A pair stays face up.',
      'Remember what you have seen, so you do not turn it over twice.',
    ],
  },
  tictactoe: {
    about:
      'Get three in a row before the other side does. Play an easy computer, one that cannot be beaten, or a friend on the same screen.',
    steps: [
      'Choose your opponent and who goes first.',
      'Take the centre if it is free.',
      'Look for a move that makes two threats at once.',
    ],
  },
  asteroids: {
    about:
      'Fly a small ship among drifting rocks and shoot them apart. Big rocks break into smaller ones, and a saucer turns up now and then.',
    steps: [
      'Turn with left and right, and thrust with up.',
      'Hold Space to keep firing.',
      'Use hyperspace only when you are trapped, because you land somewhere random.',
    ],
  },
  ships: {
    about:
      'Hide five ships on your grid, then take turns with the computer to guess where the other fleet is. Sink all five to win.',
    steps: [
      'Place your ships, or press Random.',
      'Pick a square to fire at.',
      'After a hit, try the squares next to it.',
    ],
  },
  cycles: {
    about:
      'Ride a light cycle that leaves a wall behind it, and make your rivals crash before you do. Play one or three computer riders, or a friend. The first to three rounds wins.',
    steps: [
      'Steer with the arrow keys or WASD, or swipe.',
      'You cannot stop or turn straight back.',
      'Cut across a rival to leave them less room than you have.',
    ],
  },
  draughts: {
    about:
      'Checkers against the computer or a friend. You must capture when you can, jumps can chain, and a piece that reaches the far row becomes a king.',
    steps: [
      'Choose a level and who moves first.',
      'Click or drag a piece to a dark square.',
      'Keep your back row in place early, so the other side cannot get a king.',
    ],
  },
  repeat: {
    about:
      'Watch the coloured pads light up, then press them in the same order. Each round adds one more, and the pace picks up as you go.',
    steps: [
      'Choose a speed, and whether you get retries.',
      'Press the pads, or keys 1 to 4.',
      'Say the colours to yourself in groups of three or four.',
    ],
  },
  flap: {
    about:
      'Keep a bat in the air and guide it through the gaps between stone towers. Each pair you pass is a point, and medals start at ten.',
    steps: [
      'Press Space, click or tap to flap.',
      'Use short, steady flaps and let it fall between them.',
      'Aim for the lower half of each gap.',
    ],
  },
  five: {
    about:
      'Place stones on a 15 by 15 board. The first to make an unbroken line of five in any direction wins. Play the computer or a friend.',
    steps: [
      'Choose a level and who starts.',
      'Click a crossing to place a stone.',
      'Block any open row of three before it grows.',
    ],
  },
  hopper: {
    about:
      'Get a frog across five lanes of traffic and a river of logs and turtles into one of five bays. Fill all five to reach the next level.',
    steps: [
      'Hop with the arrow keys, or tap and swipe.',
      'Ride the logs, because the water is deadly.',
      'Leave red turtles quickly, since they are about to dive.',
    ],
  },
  invaders: {
    about:
      'Stop rows of aliens before they reach the ground. They speed up as there are fewer of them, and you have only one shot on screen at a time.',
    steps: [
      'Move with left and right, and fire with Space.',
      'Use your shields, but remember that both sides wear them away.',
      'Hit the red saucer for a bonus.',
    ],
  },
  lights: {
    about:
      'Pressing a light switches it and the lights beside it. Turn the whole grid dark. Each level starts a little harder than the last.',
    steps: [
      'Press a light and see what changes.',
      'Clear one row at a time by pressing the lights below it.',
      'Ask for a hint, or undo a move, if you are stuck.',
    ],
  },
  catch: {
    about:
      'Slide a basket to catch falling fruit and avoid the bombs. Five catches in a row raise your multiplier, and a dropped fruit costs a life.',
    steps: [
      'Move with the arrow keys, the mouse or a finger.',
      'Go for the fruit that will land first.',
      'Pick up hearts to win a life back.',
    ],
  },
  lander: {
    about:
      'Bring a lander down on a pad gently and upright before the fuel runs out. Narrow pads score more, and gravity gets stronger with each level.',
    steps: [
      'Turn with left and right, and burn with up or Space.',
      'Stop your sideways drift first, then slow your fall.',
      'Land when the panel turns green.',
    ],
  },
  mole: {
    about: 'Hit the moles as they pop up in a sixty-second round. Golden ones are worth more, and bombs cost you time.',
    steps: ['Tap a mole, or use the number keys.', 'Hit five in a row to raise your multiplier.', 'Let the bombs go.'],
  },
  connect: {
    about:
      'Drop discs into seven columns and line up four of your colour across, down or diagonally. Play the computer or a friend.',
    steps: [
      'Choose a level and who starts.',
      'Click a column, or press 1 to 7.',
      'Hold the centre column, since it gives you the most ways to win.',
    ],
  },
  klondike: {
    about:
      'The classic one-player card game. Build each suit up from the ace, and stack the columns down in alternating colours. Draw one card or three.',
    steps: [
      'Drag a card, or click it and then click where it goes.',
      'Turn over face-down cards as early as you can.',
      'Double-click a card to send it home, and press H for a hint.',
    ],
  },
  fifteen: {
    about:
      'Slide numbered tiles into order, using the one empty space. Choose a 3 by 3, 4 by 4 or 5 by 5 board and beat your best time.',
    steps: [
      'Click a tile next to the gap, or a tile in line with it to move several.',
      'Finish the top row first, then the left column.',
      'Solve the last small square at the end.',
    ],
  },
  blackjack: {
    about:
      'Get closer to 21 than the dealer without going over. The chips are pretend. Blackjack pays 3 to 2, the dealer stands on 17, and you can double or split.',
    steps: [
      'Add chips to your bet and press Deal.',
      'Hit for another card or stand to keep what you have.',
      'Cash out while you are ahead to set a best score.',
    ],
  },
  runner: {
    about:
      'Run down an endless track, jump the hurdles and crates, duck under the birds and pick up coins as it speeds up.',
    steps: [
      'Press Space to jump, and hold it to go higher.',
      'Press down to duck, or to drop faster.',
      'Watch the right edge of the screen, not the runner.',
    ],
  },
  stack: {
    about:
      'Drop each sliding slab onto the tower. Anything that hangs over is cut off, so line it up well. Three perfect drops in a row win some width back.',
    steps: [
      'Press Space, click or tap to drop the slab.',
      'Drop when its edges meet the slab below.',
      'Keep a steady rhythm as it speeds up.',
    ],
  },
  towers: {
    about:
      'Move a stack of three to eight discs to the right-hand peg, one at a time, without ever putting a larger disc on a smaller one.',
    steps: [
      'Choose how many discs to start with.',
      'Click a disc and then a peg, or drag it.',
      'Try to match the minimum number of moves shown.',
    ],
  },
  master: {
    about:
      'Work out a hidden row of four colours in ten guesses. After each guess you learn how many colours are right, and how many of those are in the right place.',
    steps: [
      'Fill the four holes and press Check.',
      'A lime peg means the right colour in the right place, and a white peg means the right colour in the wrong place.',
      'Change one or two holes at a time so each guess tells you something.',
    ],
  },
  reversi: {
    about:
      'Place a disc so that it traps a line of the other colour, and all of them flip to yours. When nobody can move, the most discs wins.',
    steps: [
      'Choose a level and who starts.',
      'Click one of the marked squares.',
      'Take the corners when you can, because they never flip back.',
    ],
  },
  hangman: {
    about:
      'Guess a hidden word one letter at a time. Six wrong letters end the round. Choose a category to get a clue.',
    steps: [
      'Pick a category, or play with any word.',
      'Click a letter or type it.',
      'Start with common letters such as E, A, R and T.',
    ],
  },
  push: {
    about:
      'Push every crate onto a target in fifteen hand-made levels. You can push one crate at a time and never pull, so plan ahead.',
    steps: [
      'Walk with the arrow keys or WASD.',
      'Keep crates out of corners unless a target is there.',
      'Press Z to undo a step, or R to start the level again.',
    ],
  },
  yacht: {
    about:
      'Roll five dice up to three times each turn, keep the ones you like, and score them in one of thirteen boxes. Each box can be used once.',
    steps: [
      'Press Roll, then hold the dice you want to keep.',
      'Choose the box that suits what you have.',
      'Score 63 or more in the top half for a bonus.',
    ],
  },
  guess: {
    about:
      'Find a five-letter word in six tries. Green means the letter is in the right place, and amber means it is in the word but somewhere else. Play the daily word or as many as you like.',
    steps: [
      'Type a word and press Enter.',
      'Read the colours and rule letters out.',
      'Start with a word that has several common letters.',
    ],
  },
  boxes: {
    about:
      'Take turns drawing a line between two dots. Close a box to claim it and go again. The most boxes wins. There are four board sizes.',
    steps: [
      'Choose a board size and an opponent.',
      'Click between two dots to draw a line.',
      'Avoid drawing the third side of a box for as long as you can.',
    ],
  },
  higher: {
    about:
      'Say whether the next card will be higher or lower and see how long a run you can make. The odds are shown for each choice, and a tie keeps your streak.',
    steps: [
      'Look at the card and the odds.',
      'Choose Higher or Lower.',
      'Remember which cards have gone, because the deck is not refilled.',
    ],
  },
  sudoku: {
    about:
      'Fill the grid so that each row, column and 3 by 3 box holds 1 to 9 once. Every puzzle has exactly one answer, and there are three levels, pencil notes and hints.',
    steps: [
      'Choose a level and pick an empty square.',
      'Type a number, or switch on notes to pencil in what might fit.',
      'Use a hint or undo if you get stuck.',
    ],
  },
  missile: {
    about:
      'Protect six cities from falling warheads. Each shot leaves a burst that catches anything flying through it, so one good shot can stop several.',
    steps: [
      'Click or tap the sky to fire from the nearest base.',
      'Aim ahead of the warhead, not at it.',
      'Save missiles, because each unused one scores a bonus.',
    ],
  },
  maze: {
    about:
      'Find your way from the top left to the exit of a new maze each time, in one of three sizes, against the clock.',
    steps: [
      'Choose a size.',
      'Use the arrow keys or swipe to run to the next junction.',
      'Take a hint if you are lost. It adds five seconds.',
    ],
  },
  pegs: {
    about:
      'Jump one peg over another into an empty hole and the jumped peg comes off. Try to finish with a single peg in the centre.',
    steps: [
      'Click a peg, then a glowing hole.',
      'Work from the outside towards the middle.',
      'Undo and try another way when you run out of jumps.',
    ],
  },
  muncher: {
    about:
      'Fly round a hedge maze and collect all the pollen while four beetles hunt you, each in its own way. A sunflower makes them dizzy for a few seconds.',
    steps: [
      'Steer with the arrow keys or swipe.',
      'Press early to turn at the next corner.',
      'Save the sunflowers for when several beetles are close.',
    ],
  },
  ledge: {
    about:
      'Run and jump through four moonlit stages, stomp on beetles, find coins and power-ups in gem blocks, and reach the flag before time runs out.',
    steps: [
      'Move with left and right, and hold Shift to run.',
      'Hold jump to go higher.',
      'Land on beetles to stop them, but never on the hedgehogs.',
    ],
  },
  raid: {
    about:
      'Run, jump and shoot through three jungle stages. Flying pods drop better guns, and a guarded gate ends each stage. One hit costs a life.',
    steps: [
      'Run with left and right, and hold Z to fire.',
      'Hold up or down as you run to shoot at an angle.',
      'Press down while standing to lie flat under shots.',
    ],
  },
  rally: {
    about:
      'Race a motorbike against seven riders on a winding country road. Fast bends throw you wide, and the grass slows you down.',
    steps: [
      'Hold up for the throttle and steer with left and right.',
      'Slow down before a sharp bend, not in the middle of it.',
      'Press Space to shove a rider beside you.',
    ],
  },
  tanks: {
    about:
      'Drive a light tank through six stages and stop every enemy tank before it reaches your beacon. Bricks break, steel does not, and trees hide you.',
    steps: [
      'Drive with the arrow keys and hold Space to fire.',
      'Guard the wall around the beacon.',
      'Shoot the flashing red tanks to get a power-up.',
    ],
  },
  blast: {
    about:
      'Drop bombs in a maze to break the bricks, catch the enemies and find the exit hidden under a brick. The fire hurts you too.',
    steps: [
      'Walk with the arrow keys and press Space to drop a bomb.',
      'Step round a corner before it goes off.',
      'Clear every enemy, then leave by the exit.',
    ],
  },
  brawl: {
    about: 'Fight your way down a street, through a warehouse and across a roof, with a boss at the end of each stage.',
    steps: [
      'Walk with the arrow keys and punch with Z.',
      'Punch three times in a row for the uppercut.',
      'Step out of line when a rival pulls a fist back.',
    ],
  },
  squadron: {
    about:
      'Fly over four stages of open sea, shoot down formations and gunboats, and beat the heavy aircraft at the end of each stage.',
    steps: [
      'Fly with the arrow keys and hold Space to fire.',
      'Weave through the bullets. Only the cockpit can be hit.',
      'Press X to roll out of trouble. You get three rolls for each life.',
    ],
  },
  climb: {
    about:
      'Climb a building site to reach a kitten on the top beam while a robot rolls drums at you. There are four stages, each one faster.',
    steps: [
      'Walk to a ladder and hold up to climb.',
      'Press Space to jump over the drums.',
      'Grab a hammer to smash them, but you cannot climb while you hold it.',
    ],
  },
  pins: {
    about:
      'A pinball table with two flippers, bumpers, lanes and drop targets. Light the lanes and knock down the targets to raise your multiplier.',
    steps: [
      'Hold Space and let go to launch the ball.',
      'Use the left and right arrows for the flippers, or tap each half of the screen.',
      'Catch the ball on a raised flipper before you aim.',
    ],
  },
  ring: {
    about:
      'Box four opponents over three short rounds each. Watch for the wind-up, dodge the punch, and hit back while they are open.',
    steps: [
      'Dodge with left and right, and duck or block with down.',
      'Punch with Z and X after you slip a combination.',
      'Do not punch a raised guard, because it costs you stamina.',
    ],
  },
  haul: {
    about:
      'Drive a jeep over endless hills and see how far you can get. Collect fuel cans before the tank is empty, and do not land on the roof.',
    steps: [
      'Hold right for gas and left for the brake.',
      'In the air, gas tips the nose up and the brake tips it down.',
      'Ease off before a steep drop.',
    ],
  },
  bound: {
    about:
      'Bounce from pad to pad as high as you can. Some pads slide, some crumble, some vanish after one bounce, and springs send you flying.',
    steps: [
      'You bounce by yourself, so just steer left and right.',
      'Go off one side to come back on the other.',
      'Avoid the brown pads, because they break.',
    ],
  },
  fuse: {
    about:
      'Type a word that contains the letters on the bomb before the fuse burns down. The fuse gets shorter as you go. Play alone or with up to four people.',
    steps: [
      'Look at the letters.',
      'Type any word that has them in that order, then press Enter.',
      'Use every letter in the strip to win an extra life.',
    ],
  },
  blob: {
    about:
      'Start as a small cell, eat pellets and smaller cells, and keep away from bigger ones. The rivals are played by the computer.',
    steps: [
      'Steer with the mouse, a finger or the keys.',
      'You can eat a cell that is about a fifth smaller than you.',
      'Press Space to split and lunge, but only when nothing larger is near.',
    ],
  },
  wyrm: {
    about:
      'Grow a worm by eating glowing orbs. Your head must not touch another worm, so cut in front of rivals and eat what they leave.',
    steps: [
      'Steer towards the pointer, or turn with the arrow keys.',
      'Hold Space to boost. It costs you a little length.',
      'Circle a smaller worm to trap it.',
    ],
  },
  pit: {
    about:
      'You are a hole in the street. Swallow anything smaller than you, from cones to cars to buildings, and grow until time is up.',
    steps: [
      'Move with the mouse, a finger or the keys.',
      'Start with the small things, because larger ones will not fit yet.',
      'Keep away from rival holes that are bigger than yours.',
    ],
  },
  turf: {
    about:
      'Leave your patch, draw a loop through open ground, and get back home to claim everything inside it. Own half the map to win.',
    steps: [
      'Turn with the arrow keys, or point or swipe.',
      'Take small loops at first.',
      'Touch the trail of a rival to knock them out, and keep yours short.',
    ],
  },
  bench: {
    about:
      'Eight short tests of reaction, memory, aim and typing. Each keeps its own best score on your device, so you can see how you improve.',
    steps: [
      'Choose a test, such as Reaction or Sequence.',
      'Follow the line of instructions and press Play.',
      'Repeat it a few times, because one try says little.',
    ],
  },
  show: {
    about:
      'Name the picture or answer the clue before the clock runs out. Faster answers score more, and letters appear as time goes on.',
    steps: [
      'Choose ten clues, or play against a computer rival.',
      'Type your answer and press Enter. Wrong guesses are free.',
      'Pass if you are stuck.',
    ],
  },

  // --- Images --------------------------------------------------------------
  clipboard: {
    about:
      'Save a picture you have copied, such as a screenshot, as a PNG, JPG or WebP file. You choose the file name pattern, and it can download as soon as you paste.',
    steps: [
      'Copy a picture, then press Ctrl or Cmd + V on this page.',
      'Choose the format and the file name.',
      'Press Download.',
    ],
  },
  compress: {
    about:
      'Make pictures smaller, or make them fit the limits of a form in kilobytes, pixels or centimetres. There are ready sizes for bank exams, SSC, UPSC, NEET and PAN cards. It works on one picture or a whole batch, and your originals are not changed.',
    steps: [
      'Drop your pictures.',
      'Choose Small, Balanced or Best, or switch to a size limit and pick a ready size.',
      'Press Compress, look at before and after, and download the results.',
    ],
  },
  finish: {
    about:
      'Edit one photo from start to finish: crop, rotate and mirror it, correct the colours, choose one of 18 filters, write on it, and give it a border or cut it into a circle. The preview shows what will be saved.',
    steps: [
      'Drop or paste a photo, HEIC photos from an iPhone too.',
      'Drag the corners to crop, or type the size in pixels. Then open Colour, Filters, Text or Border.',
      'Choose a size and a format, and download. Use PNG or WebP to keep see-through parts.',
    ],
  },
  'image-convert': {
    about:
      'Change pictures between JPG, PNG, WebP, AVIF and BMP, one at a time or many together, and resize them on the way if you like.',
    steps: [
      'Drop your pictures. GIF, SVG and ICO files can be opened too.',
      'Choose the format to save as.',
      'Convert, then download them one by one or all together.',
    ],
  },
  'rotate-flip': {
    about:
      'Turn pictures by 90 degrees, mirror them left to right or top to bottom, or straighten a photo that leans. It works on one picture or a batch.',
    steps: [
      'Drop your pictures.',
      'Turn or flip them, or use the slider to level the horizon.',
      'Download the results.',
    ],
  },
  collage: {
    about:
      'Put photos together in a grid, side by side or in a tall stack, with the spacing, corners and background colour you choose.',
    steps: [
      'Drop two or more pictures.',
      'Choose a layout and drag them into order.',
      'Set the gap and colour, then download.',
    ],
  },
  markup: {
    about:
      'Point things out on a screenshot with arrows, numbers and highlights, and blur the parts you do not want to share.',
    steps: [
      'Drop or paste a screenshot.',
      'Choose a tool and draw on the picture.',
      'Blur anything private, then download it.',
    ],
  },
  exif: {
    about:
      'See the hidden details in photos: the place, the date, the camera, who made it, the caption, and whether the file says AI was used. Save copies without them, or keep just the copyright. The picture itself is not compressed again.',
    steps: [
      'Drop one photo or many.',
      'Read the details. Phone photos often include the location.',
      'Tick what should stay, if anything, and download clean copies.',
    ],
  },
  strip: {
    about:
      'Save copies of your photos with the location, camera and date taken out. JPG, PNG, WebP, HEIC and AVIF pictures are not compressed again, so they look exactly the same.',
    steps: [
      'Drop one photo or many.',
      'See which of them hold a location.',
      'Download the clean copies and share those.',
    ],
  },
  imagediff: {
    about:
      'Compare two pictures with a slider, or mark every pixel that changed. It is useful for design reviews and before and after photos.',
    steps: [
      'Drop the first picture, then the second.',
      'Choose Slider to wipe between them, or Changes to mark differences.',
      'Raise the limit to ignore tiny changes.',
    ],
  },
  passport: {
    about:
      'Crop a portrait to a 2 by 2 inch passport photo and repeat it on a 4×6 or A4 sheet for printing. Check the photo rules of the country you are applying to.',
    steps: [
      'Drop a portrait with a plain background.',
      'Centre the face, and choose the sheet and number of copies.',
      'Download the sheet and print it at full size.',
    ],
  },
  cutout: {
    about:
      'Cut a person or a clear subject out of a photo and save it on a transparent background. The cutting model is downloaded once, and your photo is not sent anywhere.',
    steps: [
      'Allow the one-time model download.',
      'Drop a photo with one clear subject and press Remove background.',
      'Adjust the edge until it looks right, then download the PNG.',
    ],
  },
  svg: {
    about:
      'Turn SVG files into PNG, JPG, WebP or PDF at exactly the size you type, or trace a logo, icon or drawing into an SVG made of real shapes.',
    steps: [
      'Choose “SVG to picture” or “Picture to shapes”, and drop your files.',
      'For pictures, type a width or height, or tick several sizes at once. For shapes, set how many colours to keep.',
      'Download the files one by one, or all together as a ZIP.',
    ],
    questions: [
      {
        q: 'Which pictures can be traced well?',
        a: 'Logos, icons and drawings with flat colours and clear edges. A photo becomes many patches of colour, more a poster than a photo.',
      },
      {
        q: 'Is the PDF sharp at any size?',
        a: 'Yes, when the SVG is made of plain shapes. If it has text, gradients or effects, the page holds a large picture of it instead, and the tool tells you.',
      },
    ],
  },
  carousel: {
    about:
      'Cut one picture into nine posts that fill a profile, into slides that join up as people swipe, or into any number of tiles. The posts come out at full post size and in the order to upload them.',
    steps: [
      'Drop a picture and choose Profile grid, Carousel or Custom tiles.',
      'Set how many pieces you want, and pull the picture to where it should sit.',
      'Download them all, and post them in the order of the numbers.',
    ],
    questions: [
      {
        q: 'Which piece do I post first?',
        a: 'For a profile grid, number 1, which is the bottom right piece. Each new post goes to the top left and pushes the others along. A carousel goes from left to right in one post.',
      },
      {
        q: 'Which shape should the grid have?',
        a: 'Tall, 3:4. Instagram profiles show every post in that shape now, so the pieces join up without anything cut off.',
      },
    ],
  },
  meme: {
    about: 'Add bold text to the top and bottom of any picture, with the outline and font that memes usually have.',
    steps: ['Drop a picture.', 'Type the top and bottom lines.', 'Download the meme.'],
  },
  ascii: {
    about:
      'Turn a photo into a picture made of letters and symbols. Pictures with strong contrast and one clear subject look best.',
    steps: [
      'Drop a picture.',
      'Set how many characters wide it should be.',
      'Copy the text, and paste it somewhere that uses a fixed-width font.',
    ],
  },
  imagelab: {
    about:
      'Invert the colours of a picture, stamp a date on it, give it a halftone or dithered look, or turn it into Base64 text for use in code.',
    steps: ['Drop or paste a picture.', 'Choose an edit.', 'Download the PNG or copy the Base64.'],
  },
  imagefx: {
    about:
      'Playful effects for photos: photo booth strips, newspaper and film looks, a fisheye bend, pixel sorting, simple traces, and a list of every colour used.',
    steps: ['Choose an effect.', 'Drop the photos it asks for.', 'Download the result.'],
  },
  picture: {
    about:
      'Quick edits for one picture: a circle crop with clear corners, a border, sharpening, pixelation, or text on a transparent PNG.',
    steps: ['Drop a picture.', 'Choose the edit and compare before and after.', 'Download the PNG.'],
  },
  filters: {
    about:
      'Give one photo or a whole set the same look, with filters such as duotone, posterize, pencil sketch, edges, emboss, hue and gamma.',
    steps: ['Drop one or more photos.', 'Choose a filter and set its strength.', 'Download the finished photos.'],
  },
  colorkey: {
    about:
      'Make a white, plain or green background transparent, or lift a signature off paper. It works on flat colours. For a busy background, use [[cutout]].',
    steps: [
      'Drop a logo, product photo or scanned signature.',
      'Pick the colour to remove and adjust how close a match it needs.',
      'Download the transparent PNG.',
    ],
  },
  gifedit: {
    about:
      'Change a GIF you already have: keep only part of it, crop it, resize it, make it faster or slower, play it backwards or there and back, and make the file smaller. Colours stay exact unless you ask for a smaller file.',
    steps: [
      'Open a GIF. It is made again after every change, and the picture you see is the file you will get.',
      'Set the size, the crop, the speed, the direction and the first and last frame.',
      'If the file is still too large, choose Smaller or Smallest, or a smaller width.',
      'Download the new GIF.',
    ],
  },
  gif: {
    about:
      'Turn pictures into an animated GIF, WebP or PNG, with fades, words and the order you like. A moving GIF or WebP opens with all its frames, or can be taken apart into separate pictures.',
    steps: [
      'Choose Make a GIF and drop your pictures, or a moving GIF, WebP or PNG. Drag the frames into order.',
      'Set the time, the direction and a fade, and add words to the frames you choose.',
      'Pick GIF, WebP or PNG, press Make, look at the result and download it.',
    ],
    questions: [
      {
        q: 'How do I make a GIF smaller?',
        a: 'Lower the width first. Then move Smaller file, less detail to about 30%, or use fewer colours. A WebP is usually smaller still.',
      },
      {
        q: 'Which file type should I choose?',
        a: 'GIF for old apps and email. WebP for websites and chats, as it is smaller and has full colour. PNG when every colour has to stay exact.',
      },
    ],
  },
  devicemock: {
    about:
      'Put a screenshot in a window, a browser, a phone, a tablet, a laptop or a monitor, or just give it a background and round corners. Turn the device in space, and show up to three in one scene.',
    steps: [
      'Drop or paste a screenshot, or up to three at once.',
      'Pick the frame and the angle.',
      'Pick a background: a colour, a gradient, a picture, or none. The first swatches come from your screenshot.',
      'Pick a size, such as the ones the App Store and Google Play ask for, and download it.',
    ],
    questions: [
      {
        q: 'Can I use it for the App Store and Google Play?',
        a: 'Yes. Choose a store under Size of the picture and the file has exactly the pixels the store asks for, with no see-through parts.',
      },
      {
        q: 'Are these real phones?',
        a: 'No, they are drawings of ordinary devices, without names or logos.',
      },
    ],
  },
  appicons: {
    about:
      'Make a favicon and every other icon a website or an app needs, from a logo, a letter or an emoji. You see it in a browser tab, on a home screen and in search results before you download.',
    steps: [
      'Drop a logo, or type a letter or an emoji.',
      'Look at it small and on a dark tab, then change the background, shape or space.',
      'Type the name of your site or app, download the ZIP and copy the code.',
    ],
    questions: [
      {
        q: 'Which files does my website need?',
        a: 'Put favicon.ico, favicon.svg, apple-touch-icon.png, the two icon files and manifest.webmanifest in the top folder of your site, and paste the HTML into the head of your pages.',
      },
      {
        q: 'Does my SVG logo stay an SVG?',
        a: 'Yes. Your own file is used as favicon.svg, letter for letter. You can add a rule that recolours it in dark browsers.',
      },
      {
        q: 'Can I get only a favicon.ico?',
        a: 'Yes. Press Only favicon.ico. It holds the 16, 32 and 48 pixel sizes.',
      },
    ],
  },
  sheets: {
    about:
      'Pack small pictures into one sprite sheet with its CSS and JSON, or lay photos out on a contact sheet with their names. To cut a picture into pieces, use Split image.',
    steps: [
      'Choose Sprite sheet or Contact sheet.',
      'Drop your pictures and set the columns and spacing.',
      'Download the sheet, or a ZIP when there are more files.',
    ],
  },

  // --- Labs ----------------------------------------------------------------
  sims: {
    about:
      'Watch and change small models: the Game of Life, falling sand, a double pendulum, orbits, a Galton board, a spirograph, the Mandelbrot set and more.',
    steps: [
      'Choose a simulation.',
      'Pause it, step through it, or change its settings.',
      'Download a picture of a moment you like.',
    ],
  },
  physics: {
    about:
      'Solve common physics formulas, such as Ohm’s law, wavelength, kinetic energy, force, pressure, the ideal gas law and half-life, with the formula shown.',
    steps: [
      'Choose what you want to find.',
      'Enter the known values in the units shown.',
      'Read the answer and the formula behind it.',
    ],
  },

  // --- Media ---------------------------------------------------------------
  media: {
    about:
      'Cut a video or audio file to the part you want, make it smaller, mute it, or save just the sound. It works in real time, so a two-minute clip takes about two minutes.',
    steps: [
      'Drop a video or audio file.',
      'Set where it should start and end.',
      'Choose the size and format, then keep the tab open while it saves.',
    ],
  },
  captions: {
    about:
      'A subtitle editor with your video beside it. Write subtitles from nothing, change words and times, repair subtitles that run early, late or drift, and save them as subtitles or as a transcript.',
    steps: [
      'Open a subtitle file, a video, or both.',
      'Change the lines, or use the timing and clean-up views for all of them at once.',
      'Save as SRT, VTT, SBV, LRC, plain text or PDF.',
    ],
  },
  transcribe: {
    about:
      'Turn what is said in a recording or a video into text with times. The speech model runs in this tab, so the recording is not uploaded. It is good with clear speech, and it makes mistakes with names, noise and several people talking at once.',
    steps: [
      'Choose a recording or a video, and the language spoken.',
      'Pick a model. The first time, it is downloaded once.',
      'Check the lines while you listen, then save them as text or subtitles.',
    ],
  },
  record: {
    about:
      'Record your screen, your camera or your voice, with no app to install. The recording is saved from this tab straight to your device.',
    steps: [
      'Choose Screen, Camera or Microphone, and a quality.',
      'Press Start and allow access when the browser asks.',
      'Press Stop, watch it back and save the file.',
    ],
  },
  noise: {
    about:
      'Play steady white, pink, brown, blue or grey noise to help you focus or fall asleep, with a volume, a tone control and a sleep timer.',
    steps: [
      'Choose a colour of noise. Pink sounds close to rain.',
      'Set a low volume and press Play.',
      'Set the sleep timer if you need it.',
    ],
  },
  beat: {
    about:
      'A metronome with time signatures, an accent on the first beat, beats split into smaller parts and a flash you can see from across the room. It also plays a steady tone, a frequency sweep, binaural beats and phone keypad tones.',
    steps: [
      'Choose Metronome, Sweep, Binaural or Keypad. The steady tone is under the metronome.',
      'Type the speed, or tap along to find it, and pick a time signature such as 3/4 or 6/8.',
      'Start with the volume low, above all with headphones.',
    ],
  },
  audio: {
    about:
      'Cut a recording, take out background noise, even out its loudness, and change its tone, speed or pitch, for the whole sound or for one part of it. It can also open the sound from a video.',
    steps: [
      'Drop an audio or video file.',
      'Select a part on the waveform if only that part should change, add an effect and listen.',
      'Save it as MP3, M4A, OGG, FLAC or WAV.',
    ],
  },
  audioconvert: {
    about:
      'Turn audio files into MP3, M4A, OGG, FLAC or WAV, many at a time, or take the sound out of a video. You choose the quality, the sample rate, and mono or stereo.',
    steps: [
      'Drop your audio files, or a video.',
      'Choose the format and the quality.',
      'Convert, then download the files one by one or as a ZIP.',
    ],
  },
  audiojoin: {
    about:
      'Join several recordings or songs into one file, with a gap or a smooth crossfade between them. Each clip can be trimmed and made louder or softer, or all of them brought to the same loudness, and the result is saved as MP3, M4A, WAV and more.',
    steps: [
      'Drop your audio files, and drag them into order.',
      'Open a clip to trim it or change its volume, or switch on Level all clips.',
      'Set the gap or crossfade, pick a format and save.',
    ],
  },
  vocals: {
    about:
      'Split a song into the voice and the music on your own device, for karaoke, practice or a remix. A trained model does it best, after a one-time download of about 39 MB. A quick cut works in seconds with no download, and suits songs with the voice in the middle.',
    steps: [
      'Drop a song, or a video with music.',
      'Choose the trained model or the quick cut, and start.',
      'Listen to the music and the voice, then save the one you want.',
    ],
  },
  spectrum: {
    about:
      'See a sound as a picture. It draws the waveform and a spectrogram of the pitches over time, and names the main pitch.',
    steps: [
      'Drop an audio or video file.',
      'Wait while it is analysed. Long files take a little longer.',
      'Save the picture.',
    ],
  },
  videoframes: {
    about:
      'Save still pictures from a video at an exact moment or at regular intervals, make a grid of thumbnails, and see details of the file.',
    steps: [
      'Drop a video that your browser can play.',
      'Go to a moment, or set how often to take a picture.',
      'Download the pictures or the grid.',
    ],
  },
  videotransform: {
    about:
      'Crop a video to a shape such as square or 9:16, rotate it, change its speed, or convert between WebM and MP4. It works in real time, so a one-minute clip takes about a minute.',
    steps: ['Drop a video.', 'Choose the shape, turn, speed and format.', 'Keep the tab open while it saves.'],
  },

  // --- Notes and data ------------------------------------------------------
  settings: {
    about:
      'Choose how BitKit looks, back up what it has stored in this browser, restore it on another device, get it ready for a journey without internet, or clear it.',
    steps: [
      'Choose a theme and text size.',
      'Download a backup file and keep it somewhere safe. With a password it holds everything, login keys and bank details too.',
      'Choose that file under Restore, here or on another device, to bring your notes and settings back.',
    ],
  },
  pipelines: {
    about:
      'Save the steps you repeat with their settings, such as joining PDFs, adding page numbers and making the file smaller, and run them on your files in one go. Pipelines with a tool that needs your hand, such as a signature, are done step by step, and each tool opens with the last result in it.',
    steps: [
      'Add a ready-made pipeline, or make your own and choose the tools in order.',
      'Press Run, add your files, and press Run again.',
      'Download the results. Share sends the steps to someone else, never your files.',
    ],
  },
  notes: {
    about:
      'A notepad that saves as you type, with checklists you can tick, tags, a Markdown preview and earlier versions of each note. Notes are kept only in this browser, so clearing site data deletes them. Export a backup if they matter.',
    steps: [
      'Press New note and start writing. The first line becomes its name unless you give it one.',
      'Press Checklist to turn lines into boxes you can tick, and add tags to find the note again.',
      'Press Export all now and then to keep a backup file.',
    ],
    questions: [
      {
        q: 'I deleted a note. Can I get it back?',
        a: 'Yes, for 30 days. Press Deleted under the list, then Restore. The note comes back with its text and tags.',
      },
      {
        q: 'Can I go back to how a note was before?',
        a: 'Press Versions above the note. A version is kept when you return to a note after a while, and before a large part of it is deleted.',
      },
      {
        q: 'Does importing replace my notes?',
        a: 'Only if you choose that. When there are notes here already, you are asked whether to add the ones from the file or to replace all of yours. Both can be undone.',
      },
      {
        q: 'Can I open notes from another app?',
        a: 'Yes, if it saves them as .md or .txt files. Press Import and choose as many as you like. Each file becomes one note.',
      },
    ],
  },
  todo: {
    about:
      'A simple list of what has to be done. Each item can have a due date, the order is yours to choose, and finished items can be hidden. The list is kept only in this browser and does not send reminders.',
    steps: [
      'Type what has to be done, choose a date if there is one, and press Add. Paste a whole list to add every line.',
      'Tick what is done. Press an item to change its words or its date.',
      'Drag the handle to change the order, or choose Due date to sort by date.',
    ],
    questions: [
      {
        q: 'What is under Today?',
        a: 'Everything that is due today, and whatever is late.',
      },
      {
        q: 'Will it remind me?',
        a: 'No. The to-do list does not send messages. Open the list and look at Today.',
      },
      {
        q: 'How do I move the list to another device?',
        a: 'Press Save a backup file here, and Open a backup file on the other device. The two lists are joined, and the newer version of an item wins.',
      },
    ],
  },
  kanban: {
    about:
      'A board with columns and cards for following work from To do to Done. You can have several boards, name the columns yourself, and move cards by dragging, with a menu or from the keyboard. It is for one person: boards stay in this browser and are not shared.',
    steps: [
      'Press Add a card under a column, type the words and press Enter. The box stays open for the next one.',
      'Drag a card to another column. On a phone, use the dots on its right side.',
      'Press a card to change its words, move it or delete it.',
    ],
    questions: [
      {
        q: 'Can I work on a board together with others?',
        a: 'No. A board is only in your browser. You can save it to a file and send that file to somebody.',
      },
      {
        q: 'How do I move a card without dragging?',
        a: 'Press the card and choose another column, or hold Alt and press an arrow key while the card is selected.',
      },
      {
        q: 'Can I change the columns?',
        a: 'Yes. Press the dots at the top of a column to rename, move or delete it, and use New column at the end to add one.',
      },
    ],
  },

  // --- Social --------------------------------------------------------------
  counter: {
    about:
      'Count the words, characters, sentences and paragraphs in a text, with the time it takes to read or say aloud. The same draft is checked against the limits for X, LinkedIn, Instagram, YouTube, page titles and more, counted the way each site counts, and the words you repeat are listed.',
    steps: [
      'Type or paste your text. The count follows as you write.',
      'Look at the limits, and pin the ones you use to the top.',
      'Choose Repeated words to see which words and phrases come up most.',
    ],
  },
  mockup: {
    about:
      'Draw a made-up chat, post, call or story in the look of a popular app, for a joke, a story, a lesson or a design. Pictures carry a small “Mock-up” mark unless you turn it off. Do not use them to mislead anyone.',
    steps: [
      'Pick a look from the gallery: a chat, a post, or a screen such as a story, a phone call or a year in review.',
      'Type the words. In a chat, add photos, dates and ticks, and drag messages to change their order.',
      'Choose the width and download the picture.',
    ],
    questions: [
      {
        q: 'Is this made by WhatsApp, Instagram or the other apps?',
        a: 'No. BitKit is not affiliated with any of them. The looks are rough copies for mock-ups.',
      },
    ],
  },
  tier: {
    about: 'Rank anything you like in rows from S to D and save the board as a picture.',
    steps: ['Type your labels, separated by commas.', 'Move each one into a tier.', 'Download the PNG.'],
  },
  socialimg: {
    about:
      'Design a post, story, banner or thumbnail at the exact size each platform asks for, or at a size of your own, with your colours, picture, text and logo. One design can be saved for many platforms at once.',
    steps: [
      'Choose a size, such as an Instagram post or a WhatsApp status, or type your own width and height.',
      'Pick a layout and background, and write your heading. Dashed lines show what each app covers or cuts.',
      'Download a PNG or JPG. For more platforms, open Several sizes at once, tick the ones you need and download a ZIP.',
    ],
    questions: [
      {
        q: 'Will my design be here next time?',
        a: 'Yes, on this device and in this browser. To keep more than one, save each under a name in My designs. Photos are kept at up to 2048 px.',
      },
      {
        q: 'What is the size for the Instagram profile grid?',
        a: 'The grid shows posts in a 3:4 frame. A 1080×1440 post fills it exactly. For a square post, keep the words inside the yellow lines.',
      },
    ],
  },
  socialfit: {
    about: 'Resize one photo for several platforms at once, or cut a round profile picture, without squashing it.',
    steps: [
      'Drop or paste a photo.',
      'Choose the sizes you need, and how the photo fills them.',
      'Download the results.',
    ],
  },
  postfmt: {
    about:
      'Split long text into a numbered thread that fits X, Threads, Bluesky or Mastodon, keep your line breaks when you paste, and tidy a set of hashtags.',
    steps: ['Paste your text.', 'Choose the platform and how to number the posts.', 'Copy each post, or all of them.'],
  },

  // --- Writing -------------------------------------------------------------
  text: {
    about:
      'Change the capitals of any text: UPPER CASE, lower case, Title Case or Sentence case. For code and file names there are camelCase, PascalCase, snake_case and kebab-case, which also suits a web address.',
    steps: ['Paste your text.', 'Choose a style. The result changes as you type.', 'Copy the result, or download it.'],
  },
  styler: {
    about:
      'Write in bold, italic, script and other letter styles that keep their look in a bio or a post. Some screen readers cannot read these letters, so use them sparingly. It also turns Roman typing into Hindi and back, changes Kruti Dev to Unicode, and repeats, reverses or plays with words.',
    steps: [
      'Type your text.',
      'Choose Fancy letters, Hindi and Roman, or Repeat and more.',
      'Copy the one you like and paste it into your post.',
    ],
  },
  emoji: {
    about:
      'Find an emoji by what it means, such as “happy” or “party”, and copy it with one click. Kaomoji are included.',
    steps: ['Type a word, or choose a group.', 'Click an emoji to copy it.', 'Paste it wherever you are writing.'],
  },
  speech: {
    about:
      'Listen to a text, a PDF, a Word document or an EPUB book in a natural voice, or in one of the voices already on your device, and follow the words as they are read. The natural voice is a one-time download of about 30 MB.',
    steps: [
      'Paste your text, or open a file and pick a page or a chapter.',
      'Choose the natural voice or a device voice, and set the speed.',
      'Press Read aloud, or make an MP3 without listening first.',
    ],
  },
  dictation: {
    about:
      'Speak, and see your words written down as you go. It keeps going when you pause, until you press Stop. Your browser does the listening, and most browsers send the sound to their maker to turn it into words.',
    steps: [
      'Choose the language you will speak.',
      'Press the microphone and talk. Pauses are fine.',
      'Press Stop, tidy the text, then copy it or send it on to Notes or another tool.',
    ],
  },
  readability: {
    about:
      'See how easy your writing is to read, with a Flesch score, a school grade and the reading time. The longest sentences are listed so you know what to fix first.',
    steps: [
      'Paste a draft.',
      'Read the score. Sixty or more is plain English.',
      'Split the long sentences it lists and check again.',
    ],
  },
  typing: {
    about:
      'Learn to touch type one letter at a time, or take a timed test of your speed and accuracy. New letters unlock when you are steady with the last ones.',
    steps: [
      'Choose Learn if you are new to it, or Speed for a test.',
      'Type what you see without looking at your hands.',
      'Practise a little each day rather than a lot at once.',
    ],
  },
  boxdraw: {
    about:
      'Draw tables, boxes and trees from plain characters, for a README, a code comment or terminal output. Columns stay lined up even with emoji and Chinese text.',
    steps: [
      'Choose Table, Box or Tree.',
      'Type your rows, one on each line.',
      'Pick a line style and copy the drawing.',
    ],
  },
  sitecopy: {
    about:
      'Write the Open Graph tags that control how your link looks when it is shared, and start a simple privacy note and terms page from your answers about your own site. Have a lawyer read the legal drafts before you rely on them.',
    steps: [
      'Choose Open Graph, Privacy or Terms.',
      'Fill in your details, and for a draft say what your site collects or offers.',
      'Answer anything left in square brackets, then copy the result.',
    ],
  },
  codetype: {
    about:
      'Practise typing real code, with its brackets and symbols, or single words, and see your speed and accuracy. You can also fill in a typing certificate.',
    steps: [
      'Choose Code or Words.',
      'Start typing. The clock begins with your first key.',
      'Fix the characters marked in red.',
    ],
  },
  cite: {
    about:
      'Write one book, journal article or web page as an APA, an MLA and a Chicago reference, following the open Citation Style Language rules. Check the result against the guide your school or journal uses.',
    steps: [
      'Choose book, journal article or web page.',
      'Add the authors, turning on Organisation for a body such as the World Health Organization, then the title and the other details.',
      'Copy the style you need, with its italics.',
    ],
  },
  extract: {
    about:
      'Pull email addresses, links, phone numbers, hashtags and numbers out of any text. It also joins broken lines, removes extra spaces, repeated lines, accents and hidden characters, finds and replaces words, and hides private details before you share.',
    steps: [
      'Paste your text.',
      'Choose Extract, Clean, Find and replace, or Hide private details.',
      'Copy the result, or download it.',
    ],
  },
  lorem: {
    about:
      'Make filler text for a design, a form or a test page, until the real words are ready. For made-up names, emails and phone numbers, use [[mock]].',
    steps: [
      'Choose how many paragraphs you need.',
      'Turn on the tags if you want HTML.',
      'Copy the text, or download it.',
    ],
  },
  mdkit: {
    about:
      'Give Markdown a consistent layout, list every link in it, or compare two versions. Code blocks are never changed.',
    steps: ['Paste your Markdown.', 'Choose Format, Links or Diff.', 'Copy the result or download a .md file.'],
  },
}
