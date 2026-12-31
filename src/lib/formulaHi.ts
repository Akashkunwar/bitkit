import type { Formula, FormulaResult } from './formula'
import type { Language } from './i18n'

/**
 * The Hindi words of the formula tools: Fractions & statistics, Tips & DIY and
 * Physics. The formulas themselves stay in one language, and a test fails when
 * a word of theirs is missing here. Date maths has its words in dateMath.ts.
 */

/** Sentences and names, exactly as the formulas write them. */
const WORDS: Record<string, string> = {
  // Fractions, primes & statistics
  'Roman numerals': 'रोमन अंक',
  'Convert an integer from 1 to 3999, or a standard Roman numeral.':
    '1 से 3999 तक की पूर्ण संख्या को रोमन में बदलें, या रोमन अंक को संख्या में।',
  'Number or numeral': 'संख्या या रोमन अंक',
  Direction: 'किधर बदलना है',
  'Number to Roman': 'संख्या से रोमन',
  'Roman to number': 'रोमन से संख्या',
  Roman: 'रोमन',
  Number: 'संख्या',
  'GCD and LCM': 'म.स. और ल.स. (GCD, LCM)',
  'Greatest common divisor and least common multiple of the integers you list.':
    'लिखी हुई पूर्ण संख्याओं का महत्तम समापवर्तक और लघुत्तम समापवर्त्य।',
  Integers: 'पूर्ण संख्याएँ',
  GCD: 'म.स. (GCD)',
  LCM: 'ल.स. (LCM)',
  'Prime factors': 'अभाज्य गुणनखंड',
  'Prime factorization of an integer up to one billion.': 'एक अरब तक की पूर्ण संख्या के अभाज्य गुणनखंड।',
  Integer: 'पूर्ण संख्या',
  Factors: 'गुणनखंड',
  Quadratic: 'द्विघात समीकरण',
  'Roots of ax² + bx + c = 0.': 'ax² + bx + c = 0 के मूल।',
  Discriminant: 'विविक्तकर',
  'Factorial, nCr, nPr': 'फ़ैक्टोरियल, nCr, nPr',
  'n up to 1000. Permutations are n! / (n − k)!.': 'n 1000 तक। क्रमचय n! / (n − k)! होता है।',
  Fractions: 'भिन्न',
  'Proper, improper, or mixed numbers such as 1 1/2.': 'सम, विषम या मिश्रित भिन्न, जैसे 1 1/2।',
  First: 'पहली',
  Second: 'दूसरी',
  Operation: 'क्या करना है',
  Add: 'जोड़ें',
  Subtract: 'घटाएँ',
  Multiply: 'गुणा करें',
  Divide: 'भाग दें',
  Result: 'जवाब',
  Decimal: 'दशमलव में',
  'Descriptive stats': 'आँकड़ों का सार',
  'Separate numbers with spaces or new lines. Sample standard deviation uses n − 1.':
    'संख्याओं के बीच खाली जगह या नई पंक्ति रखें। नमूने का मानक विचलन n − 1 से निकलता है।',
  Numbers: 'संख्याएँ',
  Count: 'गिनती',
  Sum: 'जोड़',
  Mean: 'औसत',
  Median: 'माध्यिका',
  Mode: 'बहुलक',
  Min: 'सबसे कम',
  Max: 'सबसे ज़्यादा',
  Range: 'परास',
  'Stdev (sample)': 'मानक विचलन (नमूना)',
  'Stdev (population)': 'मानक विचलन (पूरा समूह)',
  Percentiles: 'पर्सेंटाइल',
  'Any percentile of a list. Inclusive matches Excel PERCENTILE.INC; exclusive matches PERCENTILE.EXC.':
    'सूची का कोई भी पर्सेंटाइल। “समेत” Excel के PERCENTILE.INC जैसा है, और “छोड़कर” PERCENTILE.EXC जैसा।',
  Method: 'तरीका',
  'Inclusive (PERCENTILE.INC)': 'समेत (PERCENTILE.INC)',
  'Exclusive (PERCENTILE.EXC)': 'छोड़कर (PERCENTILE.EXC)',
  'Out of range': 'सीमा से बाहर',
  'Quartiles and outliers': 'चतुर्थक और अलग पड़ी संख्याएँ',
  'Five-number summary, IQR, 1.5 × IQR outlier fences, and a z-score for each value.':
    'पाँच संख्याओं में सार, IQR, 1.5 × IQR की सीमाएँ, और हर संख्या का z-स्कोर।',
  'z-scores use': 'z-स्कोर किससे निकले',
  'Sample SD (n − 1)': 'नमूने का मानक विचलन (n − 1)',
  'Population SD (n)': 'पूरे समूह का मानक विचलन (n)',
  'Lower fence': 'निचली सीमा',
  'Upper fence': 'ऊपरी सीमा',
  Outliers: 'अलग पड़ी संख्याएँ',
  None: 'कोई नहीं',
  'SD (sample)': 'मानक विचलन (नमूना)',
  'SD (population)': 'मानक विचलन (पूरा समूह)',
  'z-scores': 'z-स्कोर',
  Circle: 'वृत्त',
  'Area and circumference from the radius.': 'त्रिज्या से क्षेत्रफल और परिधि।',
  Radius: 'त्रिज्या',
  Area: 'क्षेत्रफल',
  Circumference: 'परिधि',
  Pythagoras: 'पाइथागोरस',
  'Hypotenuse of a right triangle, c = √(a² + b²).': 'समकोण त्रिभुज का कर्ण, c = √(a² + b²)।',
  'Triangle area': 'त्रिभुज का क्षेत्रफल',
  'Heron’s formula from the three side lengths.': 'तीनों भुजाओं से, हीरोन के सूत्र से।',
  'Distance and slope': 'दूरी और ढाल',
  'Straight-line distance, midpoint, and slope between two points.': 'दो बिंदुओं के बीच सीधी दूरी, मध्यबिंदु और ढाल।',
  Distance: 'दूरी',
  Midpoint: 'मध्यबिंदु',
  Slope: 'ढाल',
  undefined: 'कोई मान नहीं',
  'Linear equation': 'रैखिक समीकरण',
  'Solve ax + b = c for x.': 'ax + b = c में x निकालें।',

  // Physics
  'Voltage (Ohm)': 'वोल्टेज (ओम का नियम)',
  'V = I × R. Current in amperes, resistance in ohms.': 'V = I × R। धारा एम्पियर में, प्रतिरोध ओम में।',
  'Current (A)': 'धारा (A)',
  'Resistance (Ω)': 'प्रतिरोध (Ω)',
  Voltage: 'वोल्टेज',
  'Current (Ohm)': 'धारा (ओम का नियम)',
  'I = V / R.': 'I = V / R।',
  'Voltage (V)': 'वोल्टेज (V)',
  Current: 'धारा',
  'Resistance (Ohm)': 'प्रतिरोध (ओम का नियम)',
  'R = V / I.': 'R = V / I।',
  Resistance: 'प्रतिरोध',
  'Electrical power': 'विद्युत शक्ति',
  'P = V × I, and the same power as I²R and V²/R.': 'P = V × I। यही शक्ति I²R और V²/R से भी निकलती है।',
  Power: 'शक्ति',
  Wavelength: 'तरंगदैर्ध्य',
  'λ = c / f for light in a vacuum. c is 299,792,458 m/s.':
    'λ = c / f, निर्वात में प्रकाश के लिए। c = 299,792,458 m/s।',
  'Frequency (Hz)': 'आवृत्ति (Hz)',
  Period: 'आवर्तकाल',
  'Frequency from wavelength': 'तरंगदैर्ध्य से आवृत्ति',
  'f = c / λ for light in a vacuum.': 'f = c / λ, निर्वात में प्रकाश के लिए।',
  'Wavelength (m)': 'तरंगदैर्ध्य (m)',
  Frequency: 'आवृत्ति',
  'Sound wave': 'ध्वनि तरंग',
  'v = f × λ. Supply the speed of sound you want to use (about 343 m/s in air).':
    'v = f × λ। ध्वनि की चाल ख़ुद लिखें (हवा में लगभग 343 m/s)।',
  'Speed (m/s)': 'चाल (m/s)',
  'Kinetic energy': 'गतिज ऊर्जा',
  'KE = ½mv². Mass in kilograms, speed in metres per second.':
    'KE = ½mv²। द्रव्यमान किलोग्राम में, चाल मीटर प्रति सेकंड में।',
  'Mass (kg)': 'द्रव्यमान (kg)',
  Energy: 'ऊर्जा',
  'Potential energy': 'स्थितिज ऊर्जा',
  'PE = mgh, with g = 9.80665 m/s².': 'PE = mgh, जहाँ g = 9.80665 m/s²।',
  'Height (m)': 'ऊँचाई (m)',
  Force: 'बल',
  'F = ma. Mass in kilograms, acceleration in m/s².': 'F = ma। द्रव्यमान किलोग्राम में, त्वरण m/s² में।',
  'Acceleration (m/s²)': 'त्वरण (m/s²)',
  Momentum: 'संवेग',
  'p = mv.': 'p = mv।',
  'Velocity (m/s)': 'वेग (m/s)',
  Work: 'कार्य',
  'W = F × d when force and displacement are in the same direction.':
    'W = F × d, जब बल और विस्थापन एक ही दिशा में हों।',
  'Force (N)': 'बल (N)',
  'Distance (m)': 'दूरी (m)',
  Pressure: 'दाब',
  'P = F / A. Area in square metres.': 'P = F / A। क्षेत्रफल वर्ग मीटर में।',
  'Area (m²)': 'क्षेत्रफल (m²)',
  Density: 'घनत्व',
  'ρ = m / V. Volume in cubic metres.': 'ρ = m / V। आयतन घन मीटर में।',
  'Volume (m³)': 'आयतन (m³)',
  Speed: 'चाल',
  'Average speed from distance and time.': 'दूरी और समय से औसत चाल।',
  'Time (s)': 'समय (s)',
  Acceleration: 'त्वरण',
  'a = Δv / Δt.': 'a = Δv / Δt।',
  'Change in speed (m/s)': 'चाल में बदलाव (m/s)',
  'Ideal gas': 'आदर्श गैस',
  'n = PV / RT. Pressure in pascals, volume in m³, temperature in kelvin. R = 8.314 J/mol·K.':
    'n = PV / RT। दाब पास्कल में, आयतन m³ में, तापमान केल्विन में। R = 8.314 J/mol·K।',
  'Pressure (Pa)': 'दाब (Pa)',
  'Temperature (K)': 'तापमान (K)',
  Amount: 'मात्रा',
  // One English word for grams and for rupees. The id of the formula tells them apart.
  'simple:Amount': 'कुल रकम',
  'inflation:Amount': 'रकम',
  'Half-life': 'अर्ध-आयु',
  'Amount left after elapsed time, in the same time unit as the half-life.':
    'बीते समय के बाद बची मात्रा। समय उसी इकाई में लिखें जिसमें अर्ध-आयु है।',
  'Starting amount': 'शुरू की मात्रा',
  Elapsed: 'बीता समय',
  Remaining: 'बची मात्रा',
  'Half-lives': 'कितनी अर्ध-आयु बीतीं',

  // Tips, prices & DIY
  'Tip and split': 'टिप और बँटवारा',
  'Tip on the bill, then the total divided by the number of people.':
    'बिल पर टिप, फिर कुल रकम लोगों में बराबर बँटी हुई।',
  Bill: 'बिल',
  'Tip %': 'टिप %',
  People: 'लोग',
  Tip: 'टिप',
  Total: 'कुल',
  Each: 'हर एक का',
  'Price per unit': 'प्रति इकाई दाम',
  'Price divided by quantity. Useful for packs, weight, and length.':
    'दाम को मात्रा से भाग। पैकेट, वज़न और लंबाई के लिए काम का।',
  Price: 'दाम',
  Quantity: 'मात्रा',
  'Unit name': 'इकाई का नाम',
  'Margin and markup': 'मार्जिन और मार्कअप',
  'Margin is profit over the selling price. Markup is profit over the cost.':
    'मार्जिन यानी बिक्री दाम पर मुनाफ़ा। मार्कअप यानी लागत पर मुनाफ़ा।',
  Cost: 'लागत',
  Profit: 'मुनाफ़ा',
  Margin: 'मार्जिन',
  Markup: 'मार्कअप',
  'Return on investment': 'निवेश पर मुनाफ़ा (ROI)',
  'ROI = (end − start) / start.': 'ROI = (आखिर − शुरू) / शुरू।',
  Start: 'शुरू में',
  End: 'आखिर में',
  Gain: 'बढ़त',
  'Simple interest': 'साधारण ब्याज',
  'Interest = principal × rate × years. The rate is an annual percent.':
    'ब्याज = मूलधन × दर × साल। दर सालाना प्रतिशत है।',
  Principal: 'मूलधन',
  'Annual rate %': 'सालाना दर %',
  Years: 'साल',
  Interest: 'ब्याज',
  'Rule of 72': '72 का नियम',
  'A quick estimate of how long a compounding amount takes to double.':
    'चक्रवृद्धि से रकम कितने साल में दोगुनी होगी, इसका झटपट अनुमान।',
  'Years to double': 'दोगुना होने में साल',
  'Savings goal': 'बचत का लक्ष्य',
  'Monthly deposit, at month end, to reach a goal. Rate is the annual percent, compounded monthly.':
    'लक्ष्य तक पहुँचने के लिए हर महीने के आखिर में कितना जमा करें। दर सालाना प्रतिशत है, ब्याज हर महीने जुड़ता है।',
  Goal: 'लक्ष्य',
  'Each month': 'हर महीने',
  Inflation: 'महँगाई',
  'What today’s amount costs after inflation, and what a future amount is worth today.':
    'आज की रकम महँगाई के बाद कितनी होगी, और आगे की रकम आज कितने की है।',
  'Annual inflation %': 'सालाना महँगाई %',
  'Future cost': 'आगे की कीमत',
  'Present value': 'आज का मूल्य',
  'Net present value': 'शुद्ध वर्तमान मूल्य (NPV)',
  'One cash flow per line, starting with year 1. The initial outlay is entered separately and treated as spent today.':
    'हर पंक्ति में एक साल की रकम लिखें, पहले साल से शुरू करके। शुरुआती खर्च अलग लिखें, वह आज का खर्च माना जाता है।',
  'Discount rate %': 'छूट दर %',
  'Initial outlay': 'शुरुआती खर्च',
  'Cash flows': 'हर साल की रकम',
  'Present value of flows': 'सब रकमों का आज का मूल्य',
  'Break-even': 'लागत निकलने की बिक्री',
  'Units you need to sell so contribution covers fixed costs.': 'तय खर्च निकालने के लिए कितनी इकाइयाँ बेचनी होंगी।',
  'Fixed costs': 'तय खर्च',
  'Variable cost per unit': 'हर इकाई पर खर्च',
  Units: 'इकाइयाँ',
  Revenue: 'बिक्री की रकम',
  'Dimensional weight': 'आयतन वाला वज़न',
  'Air-freight style: (L × W × H) / divisor, in centimetres. 5000 is a common divisor. Chargeable weight is the greater of dimensional and actual.':
    'हवाई माल की तरह: (लंबाई × चौड़ाई × ऊँचाई) / भाजक, सेंटीमीटर में। 5000 आम भाजक है। पैसा ज़्यादा वाले वज़न पर लगता है।',
  'Length (cm)': 'लंबाई (cm)',
  'Width (cm)': 'चौड़ाई (cm)',
  'Height (cm)': 'ऊँचाई (cm)',
  Divisor: 'भाजक',
  'Actual weight (kg)': 'असली वज़न (kg)',
  'Dimensional kg': 'आयतन वाला वज़न (kg)',
  'Chargeable kg': 'जिस पर पैसा लगेगा (kg)',
  Paint: 'पेंट',
  'Wall area of a rectangular room, ignoring doors. Coverage is square metres per litre.':
    'आयताकार कमरे की दीवारें, दरवाज़े घटाए बिना। एक लीटर कितने वर्ग मीटर ढकता है, वह भी लिखें।',
  'Length (m)': 'लंबाई (m)',
  'Width (m)': 'चौड़ाई (m)',
  Coats: 'कितनी परत',
  'Coverage (m²/L)': 'एक लीटर में (m²/L)',
  'Wall area': 'दीवारों का क्षेत्रफल',
  Tiles: 'टाइलें',
  'How many tiles cover a floor, plus a waste allowance.':
    'फ़र्श के लिए कितनी टाइलें, टूट-फूट के लिए थोड़ी ज़्यादा जोड़कर।',
  'Room length (m)': 'कमरे की लंबाई (m)',
  'Room width (m)': 'कमरे की चौड़ाई (m)',
  'Tile length (cm)': 'टाइल की लंबाई (cm)',
  'Tile width (cm)': 'टाइल की चौड़ाई (cm)',
  'Waste %': 'टूट-फूट %',
  'Floor area': 'फ़र्श का क्षेत्रफल',
  'Concrete volume': 'कंक्रीट की मात्रा',
  'Volume of a rectangular slab. Depth is in centimetres so a typical pour is easy to type.':
    'आयताकार स्लैब का आयतन। गहराई सेंटीमीटर में लिखें।',
  'Depth (cm)': 'गहराई (cm)',
  Volume: 'आयतन',
  'Screen PPI': 'स्क्रीन का PPI',
  'Pixels per inch from the resolution and the diagonal size.': 'रिज़ॉल्यूशन और तिरछी लंबाई से हर इंच के पिक्सेल।',
  'Width (px)': 'चौड़ाई (px)',
  'Height (px)': 'ऊँचाई (px)',
  'Diagonal (in)': 'तिरछी लंबाई (इंच)',
  Stairs: 'सीढ़ियाँ',
  'Riser count from the total rise and the riser height you want. Goings are one fewer than risers.':
    'कुल ऊँचाई और एक सीढ़ी की मनचाही ऊँचाई से सीढ़ियों की गिनती। पैर रखने की जगहें उनसे एक कम होती हैं।',
  'Total rise (cm)': 'कुल ऊँचाई (cm)',
  'Target riser (cm)': 'एक सीढ़ी की ऊँचाई (cm)',
  Risers: 'कितनी सीढ़ियाँ',
  'Actual riser': 'हर सीढ़ी की असली ऊँचाई',
  Goings: 'पैर रखने की जगहें',
  'Roof pitch': 'छत की ढाल',
  'Angle and grade from rise and run, in the same unit.':
    'ऊँचाई और आड़ी दूरी से कोण और ढाल। दोनों एक ही इकाई में लिखें।',
  Rise: 'ऊँचाई',
  Run: 'आड़ी दूरी',
  Pitch: 'ढाल',
  Angle: 'कोण',
  Grade: 'ढाल प्रतिशत में',
  'Board feet': 'बोर्ड फ़ुट',
  'Board feet = thickness (in) × width (in) × length (ft) / 12.':
    'बोर्ड फ़ुट = मोटाई (इंच) × चौड़ाई (इंच) × लंबाई (फ़ुट) / 12।',
  'Thickness (in)': 'मोटाई (इंच)',
  'Width (in)': 'चौड़ाई (इंच)',
  'Length (ft)': 'लंबाई (फ़ुट)',
  'Recipe scale': 'रेसिपी घटाएँ-बढ़ाएँ',
  'One ingredient per line. It reads 1 1/2, ½, 2-3 and 1,000, before or after the name. Oven heat and times stay as they are.':
    'हर पंक्ति में एक चीज़ लिखें। 1 1/2, ½, 2-3 और 1,000 सब पढ़े जाते हैं, नाम से पहले हों या बाद में। ओवन की गर्मी और समय नहीं बदलते।',
  'Original servings': 'रेसिपी कितने लोगों की है',
  'Wanted servings': 'कितने लोगों के लिए चाहिए',
  Ingredients: 'सामग्री',
  Factor: 'कितने गुना',
  Scaled: 'नई मात्रा',
  'Left as written': 'जो नहीं बदला',
  'Cups to grams': 'कप से ग्राम',
  'US cups to grams for common ingredients. Packed flour and brown sugar vary by how you fill the cup.':
    'आम चीज़ें अमेरिकी कप से ग्राम में। आटा और ब्राउन शुगर कप भरने के तरीके से थोड़ा बदलते हैं।',
  Ingredient: 'चीज़',
  Cups: 'कप',
  Grams: 'ग्राम',

  // What went wrong
  'Roman numerals here cover 1 to 3999.': 'यहाँ रोमन अंक 1 से 3999 तक हैं।',
  'Use the letters I, V, X, L, C, D, and M.': 'सिर्फ़ I, V, X, L, C, D और M लिखें।',
  'That is not a standard Roman numeral.': 'यह सही रोमन अंक नहीं है।',
  'Enter at least one integer.': 'कम से कम एक पूर्ण संख्या लिखें।',
  'Enter an integer from 0 to 1000.': '0 से 1000 तक की पूर्ण संख्या लिखें।',
  'Enter an integer from 2 to 1,000,000,000.': '2 से 1,000,000,000 तक की पूर्ण संख्या लिखें।',
  'Enter n and k from 0 to 1000.': 'n और k 0 से 1000 तक लिखें।',
  'The coefficient a cannot be zero.': 'a 0 नहीं हो सकता।',
  'a cannot be zero.': 'a 0 नहीं हो सकता।',
  'Use a fraction like 3/4 or a mixed number like 1 1/2.': 'भिन्न 3/4 की तरह लिखें, या 1 1/2 की तरह।',
  'A fraction cannot have a denominator of zero.': 'भिन्न में नीचे 0 नहीं हो सकता।',
  'Choose an operation.': 'जोड़, घटाव, गुणा या भाग चुनें।',
  'Enter at least one number.': 'कम से कम एक संख्या लिखें।',
  'List at least one percentile, such as 25 or P90.': 'कम से कम एक पर्सेंटाइल लिखें, जैसे 25 या P90।',
  'Percentiles run from 0 to 100.': 'पर्सेंटाइल 0 से 100 तक होते हैं।',
  'Those lengths do not form a triangle.': 'इन लंबाइयों से त्रिभुज नहीं बनता।',
  'Cost cannot be zero when computing markup.': 'मार्कअप निकालने के लिए लागत 0 से बड़ी लिखें।',
  'Price has to be above the variable cost.': 'दाम हर इकाई के खर्च से ज़्यादा होना चाहिए।',
  'Enter at least one cash flow.': 'कम से कम एक साल की रकम लिखें।',
  'Enter at least one ingredient.': 'कम से कम एक चीज़ लिखें।',
}

/** What the messages call a box, where that is not its label in small letters. */
const NAMES: Record<string, string> = {
  'this box': 'यहाँ',
  rate: 'दर',
  inflation: 'महँगाई',
  'cash flow': 'हर साल की रकम',
  'variable cost': 'हर इकाई पर खर्च',
  'elapsed time': 'बीता समय',
  sides: 'भुजाएँ',
  servings: 'कितने लोग',
  'rise and riser': 'दोनों ऊँचाइयाँ',
  'tile area': 'टाइल का आकार',
}

const bare = (label: string) =>
  label
    .replace(/\s*(?:\([^)]*\)|%)$/, '')
    .replace(/^the /i, '')
    .toLowerCase()

for (const [label, hindi] of Object.entries(WORDS)) {
  if (!/[.]$|^\w+:/.test(label)) NAMES[bare(label)] ??= hindi.replace(/\s*(?:\([^)]*\)|%)$/, '')
}

const name = (label: string) => (Object.hasOwn(NAMES, bare(label)) ? NAMES[bare(label)] : label)

/** For the cups to grams list. `cupToGrams` reads these names too. */
const INGREDIENTS: Record<string, string> = {
  water: 'पानी',
  milk: 'दूध',
  flour: 'आटा',
  sugar: 'चीनी',
  'brown sugar': 'ब्राउन शुगर',
  butter: 'मक्खन',
  honey: 'शहद',
  oil: 'तेल',
  rice: 'चावल',
  oats: 'ओट्स',
  cocoa: 'कोको',
  salt: 'नमक',
}
const ingredient = (name: string) => INGREDIENTS[name] ?? name

const MESSAGES: [pattern: RegExp, hindi: (what: string) => string][] = [
  [/^Enter a number for (.+)\.$/, (what) => `${name(what)}: संख्या लिखें।`],
  [/^(.+) cannot be zero\.$/, (what) => `${name(what)}: 0 से हिसाब नहीं होगा।`],
  [/^(.+) cannot be negative\.$/, (what) => `${name(what)}: 0 या उससे बड़ी संख्या लिखें।`],
  [/^(.+) must be above zero\.$/, (what) => `${name(what)}: 0 से बड़ी संख्या लिखें।`],
  [/^(.+) must be above -100%\.$/, (what) => `${name(what)}: -100% से ज़्यादा लिखें।`],
  [/^“(.+)” is not a number\.$/, (what) => `“${what}” संख्या नहीं है।`],
  [/^“(.+)” is not an integer\.$/, (what) => `“${what}” पूर्ण संख्या नहीं है।`],
  [/^“(.+)” is not a percentile from 0 to 100\.$/, (what) => `“${what}” 0 से 100 के बीच का पर्सेंटाइल नहीं है।`],
  [/^Known ingredients: (.+)\.$/, (what) => `ये चीज़ें पता हैं: ${what.split(', ').map(ingredient).join(', ')}।`],
]

/** Letters and signs, such as "x₁", "nCr" and "Q1", are the same in both languages. */
const word = (text: string, id = '') => WORDS[`${id}:${text}`] ?? (Object.hasOwn(WORDS, text) ? WORDS[text] : text)

function message(text: string): string {
  if (Object.hasOwn(WORDS, text)) return WORDS[text]
  for (const [pattern, hindi] of MESSAGES) {
    const found = pattern.exec(text)
    if (found) return hindi(found[1])
  }
  return text
}

const inHindi = (formula: Formula): Formula => ({
  ...formula,
  label: word(formula.label),
  hint: word(formula.hint),
  fields: formula.fields.map((field) => ({
    ...field,
    label: word(field.label, formula.id),
    ...(field.suggest && { suggest: field.suggest.map(ingredient), sample: ingredient(field.sample ?? '') }),
    options: field.options?.map((option) => ({ ...option, label: word(option.label) })),
  })),
  run: (raw) => {
    let rows: FormulaResult[]
    try {
      rows = formula.run(raw)
    } catch (error) {
      throw error instanceof Error ? new Error(message(error.message)) : error
    }
    return rows.map((row) => ({ ...row, label: word(row.label, formula.id), value: word(row.value) }))
  },
})

const made = new WeakMap<Formula[], Formula[]>()

/** The same formulas in the visitor's language. */
export function formulasIn(language: Language, formulas: Formula[]): Formula[] {
  if (language !== 'hi') return formulas
  let hindi = made.get(formulas)
  if (!hindi) made.set(formulas, (hindi = formulas.map(inHindi)))
  return hindi
}
