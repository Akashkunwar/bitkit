/**
 * What people call the units in the Unit converter, so that "square feet" or
 * "gb to mb" finds it. The names are repeated from src/lib/unitConvert.ts
 * because the converter itself is far too large to load with the home page;
 * src/test/unitWords.test.ts fails when a unit there is missing here. The
 * search reads through a plural "s", so only other plurals are listed.
 */
export const UNIT_WORDS = [
  'nm,nanometre,nanometer,µm,micrometre,micrometer,micron,mm,millimetre,millimeter,cm,centimetre,centimeter,metre,meter',
  'km,kilometre,kilometer,inch,inches,ft,foot,feet,yd,yard,gaj,mi,mile,nmi,nautical mile,thou,mil,astronomical unit,au',
  'light year,ly,length,distance,height,square millimetre,square millimeter,mm²,square centimetre,square centimeter,cm²',
  'square metre,square meter,sq m,sqm,m²,hectare,ha,square kilometre,square kilometer,km²,square inch,square inches,in²',
  'square foot,square feet,sq ft,sqft,ft²,square yard,sq yd,yd²,acre,ac,square mile,mi²,cent,guntha,area',
  'ml,millilitre,milliliter,cc,litre,liter,cubic metre,cubic meter,m³,cubic centimetre,cubic centimeter,cm³,cubic inch',
  'cubic inches,in³,cubic foot,cubic feet,ft³,teaspoon,tsp,tablespoon,tbsp,fluid ounce,fl oz,cups to ml,pint,pt,quart,qt,gallon,gal',
  'imperial gallon,volume,mg,milligram,gram,gm,kg,kilogram,kilo,tonne,metric ton,quintal,ounce,oz,pound,lb,lbs,stone,st',
  'short ton,ton,long ton,lt,carat,ct,tola,mass,weight units,celsius,centigrade,°c,fahrenheit,°f,kelvin,rankine,°r,temperature',
  'metre per second,metres per second,meters per second,m/s,kilometre per hour,kilometres per hour,kilometers per hour',
  'km/h,kmh,kph,mile per hour,miles per hour,mph,knot,kn,feet per second,ft/s,mach,ma,speed of light',
  'nanosecond,ns,microsecond,µs,millisecond,ms,seconds to minutes,sec,minutes to hours,min,hr,days to hours,weeks to days,wk',
  'months to days,mo,years to days,yr,decade,dec,century,centuries,time units,bit,byte,kb,kilobyte,mb,megabyte,gb,gigabyte,tb,terabyte,pb,petabyte,kib,kibibyte,mib,mebibyte',
  'gib,gibibyte,tib,tebibyte,data size,bits per second,bit/s,bps,kilobits per second,kbit/s,kbps,megabits per second',
  'mbit/s,mbps,gigabits per second,gbit/s,gbps,bytes per second,b/s,kilobytes per second,kb/s,megabytes per second,mb/s',
  'gigabytes per second,gb/s,transfer rate,pascal,pa,hectopascal,hpa,kilopascal,kpa,megapascal,mpa,bar,millibar,mbar',
  'atmosphere,atm,pounds per square inch,psi,millimetre of mercury,mmhg,inch of mercury,inhg,torr,pressure,joule,kilojoule',
  'kj,megajoule,mj,calorie,calories,cal,kilocalorie,kcal,food calorie,watt hour,wh,kilowatt hour,kwh,electricity,british thermal unit',
  'btu,electronvolt,ev,foot pound,ft lbf,energy,watt,kilowatt,kw,megawatt,mw,horsepower,hp,mechanical horsepower',
  'metric horsepower,ps,btu per hour,btu/h,ton of refrigeration,ac ton,tr,power,degree,radian,rad,gradian,gon,arcminute',
  'arcsecond,turn,angle,hertz,hz,kilohertz,khz,megahertz,mhz,gigahertz,ghz,revolutions per minute,rpm,frequency,newton',
  'kilonewton,dyne,dyn,kilogram force,kgf,pound force,lbf,force,kilometres per litre,kilometers per liter,km/l,mileage',
  'litres per 100 km,liters per 100 km,l/100 km,miles per gallon,mpg,fuel economy',
].flatMap((line) => line.split(','))
