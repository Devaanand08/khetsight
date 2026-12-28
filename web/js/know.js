// The helper that lives inside the app: finds which crop, disease or topic a question is about,
// in English, Tamil, Hindi or romanised words. It never invents: every answer is written in the app.
export const CROPS = {
  Rice: 'rice paddy nel dhan dhaan chawal நெல் நெற்ப அரிசி धान चावल', Tomato: 'tomato thakkali tamatar தக்காளி टमाटर', Potato: 'potato aloo aalu urulai உருளை आलू',
  Maize: 'maize corn makka makkacholam மக்காச்சோள மக்காசோள मक्क मक्का भुट्ट', Capsicum: 'capsicum bell_pepper shimla kudaimilagai குடைமிளகா குடை_மிளகா शिमला', Grape: 'grape angoor angur thiratchai திராட்சை अंगूर',
  Apple: 'apple seb ஆப்பிள் सेब', Cherry: 'cherry cherries செர்ரி चेरी', Peach: 'peach aadu பீச் आड़ू', Strawberry: 'strawberr ஸ்ட்ராபெ स्ट्रॉबेर', Orange: 'orange citrus santra ஆரஞ்சு எலுமிச்சை संतर नींबू नारंगी', 'Squash and pumpkin': 'pumpkin squash poosani kaddu பூசணி कद्दू',
};
const OTHER = 'wheat gehu gehun cotton kapas paruthi sugarcane ganna karumbu chilli chili mirch milagai onion pyaz vengayam banana kela vazhai groundnut peanut moongfali verkadalai turmeric haldi manjal mango coconut brinjal okra bhindi soybean soya bajra jowar ragi mustard sarson கோதுமை பருத்தி கரும்பு மிளகாய் வெங்காய வாழை நிலக்கடலை வேர்க்கடலை மஞ்சள்_பயிர் மாம்பழ மாமர தென்னை கத்தரி வெண்டை கேழ்வரகு கம்பு गेहूँ गेहूं कपास गन्न मिर्च प्याज केल मूंगफली हल्दी आम_ नारियल बैंगन भिंडी सोयाबीन बाजर ज्वार रागी सरसों';
const SICK = 'disease sick spot yellow blight rot rust curl dry dying insect pest worm fungus mould mold powder wilt problem wrong infect noi nooi pulli puzhu rog bimari keeda dhabb நோய் புள்ளி மஞ்ச கருக கருகல் அழுக துரு சுருள சுருண் காய்ந்து பூச்சி புழு பூஞ்ச வாடு வாடி பாதி रोग बीमार धब्ब पील पीली सड़ झुलस सूख मुड़ कीड़ कीट फफूं मुरझ खराब';
// id: words to look for, the answer (its Tamil and Hindi are in data/words.json), and where to go next
export const TOPICS = {
  dose: ['dose dosage how_much_spray which_spray spray pesticide fungicide insecticide chemical medicine marundhu marunthu dawa davai மருந்து பூச்சிக்கொல்லி தெளி दवा दवाई कीटनाशक छिड़क स्प्रे', 'I do not give spray names or doses, because a wrong dose can harm you, your crop and your buyers. Show the leaf photo to your agriculture officer, or call the free Kisan Call Centre on 1800 180 1551.', 'call'],
  quintal: ['quintal kvintal குவிண்டால் குவின்டால் क्विंटल कुंतल', 'One quintal is 100 kilograms. That is the same as 2 bags of 50 kg.', 'yield'],
  tonne: ['tonne ton_ tons டன் टन', 'One tonne is 1,000 kilograms. That is 10 quintals, or 20 bags of 50 kg.', 'yield'],
  water: ['water irrigat thanneer thanni paani pani sinchai rain_ mazhai barish தண்ணீர் நீர்ப்பாசன பாசன மழை पानी सिंचाई बारिश वर्षा', 'Open "My field", find your village and tap your field. The app looks at the rain and your soil and tells you when to water. Before you water, dig a hand deep. If the soil there is damp, wait.', 'field'],
  harvest: ['harvest yield how_many_bags production vilaichal magasool upaj paidawar விளைச்சல் மகசூல் மூட்டை அறுவடை उपज पैदावार उत्पादन बोरी कितनी_बोर', 'Open "Harvest", choose your district and crop, and enter your acres. You will see how many bags fields like yours usually give.', 'yield'],
  fertiliser: ['fertili urea dap potash nitrogen manure compost uram khad உரம் உரத்த யூரியா தழைச்சத்து खाद उर्वरक यूरिया नाइट्रोजन', 'The right fertiliser depends on your soil, so test the soil first. Too much nitrogen makes leaves soft and brings more disease. Give it in small amounts at different times, not all at once. Your agriculture office can tell you the amount for your crop.', 'call'],
  soil: ['soil_test test_soil soil_health test_my_soil mann_parisothan man_parisothanai mitti_jaanch மண்_பரிசோதனை மண்ணைப்_பரிசோ மண்_ஆய்வு मिट्टी_की_जांच मिट्टी_की_जाँच मिट्टी_जांच मृदा', 'Take soil from 5 or 6 places in your field, a hand deep. Mix it, dry it in the shade and take about half a kilogram to the nearest soil testing lab or Krishi Vigyan Kendra. Ask for a Soil Health Card.', 'call'],
  photo: ['photo picture camera image padam pugaippadam படம் புகைப்பட फोटो तस्वीर चित्र', 'Open "Leaf" and press the yellow button. Take one leaf, close up, in daylight. Keep the leaf still and let it fill the picture.', 'leaf'],
  price: ['price rate_ market mandi sell vilai bhav daam விலை சந்தை விற்க भाव दाम मंडी कीमत बेच', 'I do not have market prices. Ask at your nearest mandi, or call the free Kisan Call Centre on 1800 180 1551.', 'call'],
  scheme: ['scheme subsidy loan insurance pm_kisan pm-kisan kisan_credit thittam kadan yojana karz bima திட்டம் மானியம் கடன் காப்பீடு योजना सब्सिडी कर्ज ऋण बीमा', 'I do not have details of government schemes, loans or insurance. Your agriculture office or the free Kisan Call Centre on 1800 180 1551 can tell you what you can get.', 'call'],
  offline: ['offline internet network without_net இணைய நெட்வொர்க் इंटरनेट नेटवर्क', 'After the first use, the leaf check, harvest page and this helper work without internet. The map, weather and satellite need internet.', null],
  trust: ['accurate accuracy correct_ trust reliable sure_ துல்லிய நம்பலாம் சரியாக_இருக்குமா सही_है भरोस सटीक', 'The leaf check is right about 8 times in 10 on photos from real fields. Harvest numbers are district averages. Use both as a first guess and check with your agriculture officer.', null],
  call: ['call phone number officer talk_to helpline expert அழை தொலைபேசி எண் அதிகாரி फोन नंबर अधिकारी कॉल हेल्पलाइन', 'Call the free Kisan Call Centre on 1800 180 1551. They speak many Indian languages.', 'call'],
  hello: ['hello hi_ hey vanakkam namaste help who_are what_can வணக்கம் உதவி யார்_நீ नमस्ते मदद कौन_हो हेलो', 'Hello. You can ask me about leaf diseases, watering, harvest, soil and fertiliser. Speak or type in your own words.', null],
  thanks: ['thank nandri dhanyavad shukriya நன்றி धन्यवाद शुक्रिया', 'You are welcome. I wish you a good harvest.', null],
};
const norm = s => ' ' + s.toLowerCase().normalize('NFC').replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim() + ' ';
// A word counts when it starts with the key, so endings may differ. "_" is a space; at the end it means the whole word.
const keys = s => s.split(' ').map(k => ' ' + k.replaceAll('_', ' ').replace('pm-kisan', 'pm kisan')), hits = (q, list) => list.filter(k => q.includes(k));
const K = Object.fromEntries(Object.entries(CROPS).map(([k, v]) => [k, keys(v)])), TK = Object.fromEntries(Object.entries(TOPICS).map(([k, v]) => [k, keys(v[0])])), OK = keys(OTHER), SK = keys(SICK);
const same = (a, b) => { const n = Math.min(a.length, b.length); let i = 0; while (i < n && a[i] === b[i]) i++; return i >= 3 && (i >= 5 || i === n || (i === n - 1 && n > 3 && Math.abs(a.length - b.length) < 3)); };
const COMMON = new Set('leaf leaves plant plants crop with that from and the until small large இலை இலைகளில் இலையில் இலைகள் செடி पत्ती पत्तियों पत्तियाँ पर और के का की में से'.split(' '));

export function understand(text, info, names) {   // names: t => [t in English, Tamil, Hindi]
  const q = norm(text), words = q.trim().split(' ').filter(w => w.length > 2 && !COMMON.has(w));
  const crop = Object.keys(K).filter(c => hits(q, K[c]).length), other = !crop.length && hits(q, OK).length > 0, sick = hits(q, SK).length;
  const topic = Object.keys(TK).map(k => [hits(q, TK[k]).length, k]).filter(t => t[0]).sort((a, b) => b[0] - a[0])[0]?.[1] || null;
  const pool = Object.keys(info).filter(k => !info[k].healthy && (!crop.length || crop.includes(info[k].crop)));
  const score = k => Math.max(...names(info[k].name).map((nm, l) => { const a = norm(nm).trim().split(' ').filter(w => w.length > 2 && !COMMON.has(w)), b = norm(names(info[k].signs)[l]).trim().split(' ').filter(w => w.length > 3 && !COMMON.has(w)); const f = a.filter(w => words.some(x => same(x, w))).length; return f * 3 + (f === a.length ? 2 : 0) + b.filter(w => words.some(x => same(x, w))).length; }));
  const rank = pool.map(k => [score(k), k]).sort((a, b) => b[0] - a[0]), [best, id] = rank[0] || [0], next = rank[1]?.[0] || 0;
  if (topic === 'dose' || (topic && !crop.length && !sick)) return { kind: 'topic', topic, crop: crop[0], ids: best > 3 ? [id] : [] };
  if (crop.length && ((best >= 4 && best > next) || (best === 3 && next < 2))) return { kind: 'disease', ids: [id], crop: crop[0] };
  if (!crop.length && !other && best >= 8 && best > next) return { kind: 'disease', ids: [id], crop: info[id].crop };
  if (other && (sick || !topic)) return { kind: 'other', ids: [] };
  if (crop.length && sick) return { kind: 'crop', crop: crop[0], ids: rank.filter(r => r[0] >= Math.max(1, best - 2)).slice(0, 4).map(r => r[1]) };
  if (topic) return { kind: 'topic', topic, crop: crop[0], ids: [] };
  if (crop.length) return { kind: 'crop', crop: crop[0], ids: [] };
  if (sick) return { kind: 'which', ids: [] };
  return { kind: 'none', ids: [] };
}
// A spray dose from an AI could hurt someone, so any answer that holds one is not shown.
const AMT = '(ml|millilit\\w*|mg|g|gm|gms|grams?|%|मिली\\p{L}*|मि\\.?\\s?ली|ग्राम|மி\\.?\\s?லி|மில்லி\\p{L}*|கிராம்)(?![\\p{L}\\p{M}])', PER = '(water|lit(re|er)s?|\\bl\\b|spray|tank|पानी|लीटर|लिटर|छिड़|टंकी|தண்ணீ|லிட்டர|தெளி)';
const DOSE = [new RegExp(`\\d[\\d.,–-]*\\s*${AMT}[^.।\\n]{0,40}${PER}`, 'iu'), new RegExp(`${PER}[^।\\n]{0,40}?\\d[\\d.,–-]*\\s*${AMT}`, 'iu')];
export const hasDose = s => DOSE.some(r => r.test(s));
