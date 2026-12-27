// More of the Dept Ops screen's labels in Hindi (lib/ims/uiHindi) - routing, crew, trucks, carpets, flowers and the sentence pieces
// the screen builds around a number or a name. One per line: English ¦ Hindi.
const LIST = String.raw`
Add a site ¦ साइट जोड़ें
📌 Fixed at your venue ¦ 📌 आपके वेन्यू पर फिक्स
📌 Fixed at your venues ¦ 📌 आपके वेन्यू पर फिक्स
venues ¦ वेन्यू
Pieces ¦ पीस
Power / genset ¦ बिजली / जेनसेट
Send items to another event ¦ सामान दूसरे इवेंट में भेजें
Send item to another event ¦ सामान दूसरे इवेंट में भेजें
None yet, so everything returns to the production house. Add a site to send items straight there instead. ¦ अभी कोई नहीं, इसलिए सब प्रोडक्शन हाउस वापस जाएगा। सामान सीधे वहाँ भेजने के लिए साइट जोड़ें।
Transfer sites ¦ ट्रांसफ़र साइटें
Auto — whatever is left after the sites ¦ ऑटो — साइटों के बाद जो बचे
✓ Confirm — back to production house ¦ ✓ कन्फ़र्म — प्रोडक्शन हाउस वापस
left to route ¦ भेजना बाकी
nothing to route ¦ भेजने को कुछ नहीं
going to this destination ¦ इस जगह जा रहा है
going ¦ जा रहा है
kept in stock ¦ स्टॉक में रखा
needs repair (kept in stock) ¦ रिपेयर चाहिए (स्टॉक में रखा)
broken — written off, removed from stock ¦ टूटा — स्टॉक से हटाया
(kept in stock — fix before next use): ¦ (स्टॉक में रखा — अगली बार से पहले ठीक करें):
voice note ¦ वॉइस नोट
voice note from the sending site — listen before it arrives ¦ भेजने वाली साइट का वॉइस नोट — सामान आने से पहले सुनें
note for site ¦ साइट के लिए नोट
Stop ¦ रोकें
Mic not allowed ¦ माइक की इजाज़त नहीं
mic blocked ¦ माइक बंद
No mic on this device ¦ इस डिवाइस पर माइक नहीं
no mic ¦ माइक नहीं
Allow microphone access for this site in the browser settings. Phones only allow it on https:// pages. ¦ ब्राउज़र सेटिंग में इस साइट को माइक की इजाज़त दें। फ़ोन सिर्फ़ https:// पेज पर देते हैं।
Upload failed ¦ अपलोड नहीं हुआ
Report issue ¦ समस्या बताएँ
issue ¦ समस्या
Actually spent ¦ असल खर्च
Add an item, e.g. ladder ¦ आइटम जोड़ें, जैसे सीढ़ी
Add another dihari (shift) for this day ¦ इस दिन के लिए एक और दिहाड़ी (शिफ़्ट) जोड़ें
Add another dihari (shift) this day ¦ इस दिन एक और दिहाड़ी (शिफ़्ट) जोड़ें
Add crew type ¦ क्रू टाइप जोड़ें
Add on-site expense ¦ साइट का खर्च जोड़ें
Add truck ¦ ट्रक जोड़ें
Add trip ¦ ट्रिप जोड़ें
Add an item not in this deal ¦ डील के बाहर का आइटम जोड़ें
spares or extras — goes on the challan ¦ स्पेयर या एक्स्ट्रा — चालान में जाएगा
Added on trucks (not in the deal) ¦ ट्रक में जोड़ा (डील में नहीं)
goes on this trip and its challan ¦ इस ट्रिप और इसके चालान में जाएगा
No item picked ¦ कोई आइटम नहीं चुना
Not added — this trip can no longer be loaded (it left, or you can't edit Planning). ¦ नहीं जुड़ा — इस ट्रिप में अब लोड नहीं हो सकता (ट्रिप निकल गई, या आप प्लानिंग एडिट नहीं कर सकते)।
in stock ¦ स्टॉक में
All ¦ सब
No item matches this search. ¦ इस खोज से कोई आइटम नहीं मिला।
Trucks & dismantle ¦ ट्रक और डिसमेंटल
Dismantle ¦ डिसमेंटल
Going ¦ जाना
Return ¦ वापसी
Going · Loading & dispatch ¦ जाना · लोडिंग और डिस्पैच
Dismantle · Routing ¦ डिसमेंटल · रूटिंग
all routed ¦ सब भेज दिया
no trucks yet ¦ अभी कोई ट्रक नहीं
New truck ¦ नया ट्रक
Save truck ¦ ट्रक सेव करें
Cancel ¦ रद्द करें
saved once vehicle no. and driver are filled ¦ गाड़ी नंबर और ड्राइवर भरने पर ही सेव होगा
optional · 10 digits ¦ ज़रूरी नहीं · 10 अंक
on this event ¦ इस इवेंट पर
Fill these first: ¦ पहले ये भरें:
nothing can be loaded on this truck until they are filled. ¦ इन्हें भरे बिना इस ट्रक में कुछ लोड नहीं होगा।
A new truck can be added after that. ¦ उसके बाद नया ट्रक जोड़ सकते हैं।
Open truck ¦ ट्रक खोलें
Details needed ¦ जानकारी भरें
still has space ¦ में अभी जगह है
fill it before adding another truck. ¦ दूसरा ट्रक जोड़ने से पहले इसे भरें।
Fill this truck ¦ यह ट्रक भरें
is still empty ¦ अभी खाली है
load it, or change its vehicle if a different truck is going. ¦ इसे लोड करें, या कोई दूसरा ट्रक जा रहा है तो इसकी गाड़ी बदलें।
Change its vehicle ¦ इसकी गाड़ी बदलें
Nothing loaded yet - tap another vehicle to change this truck. ¦ अभी कुछ लोड नहीं हुआ - ट्रक बदलने के लिए दूसरी गाड़ी पर टैप करें।
It leaves the loading list - its challan stays in 📜 Challan History. ¦ यह लोडिंग लिस्ट से हट जाएगा - इसका चालान 📜 चालान हिस्ट्री में रहेगा।
Fill this first ¦ पहले इसे भरें
Add new truck anyway ¦ फिर भी नया ट्रक जोड़ें
Save this truck first, then add the next one. ¦ पहले यह ट्रक सेव करें, फिर अगला जोड़ें।
Fill this truck's details first, then add the next one. ¦ पहले इस ट्रक की जानकारी भरें, फिर अगला ट्रक जोड़ें।
Remove truck ¦ ट्रक हटाएँ
Adjust crew per day and per shift (e.g. drop the evening, or keep 1 in evening) ¦ हर दिन और शिफ़्ट का क्रू बदलें (जैसे शाम हटाएँ, या शाम में 1 रखें)
Another department has items on this truck ¦ इस ट्रक पर दूसरे विभाग का सामान भी है
Availability — ¦ उपलब्धता —
Back to the calendar ¦ कैलेंडर पर वापस
Base rent of the units we own ¦ हमारे अपने सामान का बेस किराया
Booked by ¦ बुक किया
Build this deal in Studio ¦ स्टूडियो में यह डील बनाएँ
Building the PDF… ¦ PDF बन रहा है…
Making PDF… ¦ PDF बन रहा है…
By day / shift ¦ दिन / शिफ़्ट के हिसाब से
Call ¦ कॉल करें
add driver phone ¦ ड्राइवर का फ़ोन डालें
Canopy team ¦ कैनोपी टीम
Canopy: ¦ कैनोपी:
Choose a different carpet… ¦ दूसरा कारपेट चुनें…
Choose a different design… ¦ दूसरा डिज़ाइन चुनें…
Choose another carpet… ¦ दूसरा कारपेट चुनें…
Choose another design… ¦ दूसरा डिज़ाइन चुनें…
Chosen — tap to undo ¦ चुना गया — वापस करने के लिए टैप करें
Click to open full size ¦ पूरा देखने के लिए क्लिक करें
Close the fabric shortfalls ¦ फ़ैब्रिक की कमी पूरी करें
Colour for ¦ रंग —
Crew booked across: ¦ क्रू बुक हुआ:
Crew kept ¦ रखा गया क्रू
Crew per function ¦ हर फ़ंक्शन का क्रू
Crew this day ¦ इस दिन का क्रू
Crew today ¦ आज का क्रू
Customer demand ¦ ग्राहक की माँग
Date category discount ¦ तारीख कैटेगरी डिस्काउंट
Date category markup ¦ तारीख कैटेगरी मार्कअप
Day ¦ दिन
Deck ¦ डेक
View deck ¦ डेक देखें
Department Head ¦ विभाग हेड
Download ¦ डाउनलोड
Download this department as PDF ¦ यह विभाग PDF में डाउनलोड करें
Driver name ¦ ड्राइवर का नाम
Vehicle no. ¦ गाड़ी नंबर
Phone (10 digits) ¦ फ़ोन (10 अंक)
Enter the driver's phone to enable Call ¦ कॉल के लिए ड्राइवर का फ़ोन डालें
Element ¦ एलिमेंट
Enter ¦ डालें
Events on ¦ इवेंट —
Expense ¦ खर्च
What was it for? ¦ किस लिए था?
Extra hands needed for ¦ अतिरिक्त लोग चाहिए —
Extra pieces on this truck beyond what the item needs (overload) ¦ इस ट्रक पर ज़रूरत से ज़्यादा पीस (ओवरलोड)
Fabric Bangali worker ¦ फ़ैब्रिक बंगाली कारीगर
Fabric shortfalls · ¦ फ़ैब्रिक की कमी ·
Flower ¦ फूल
Free on the event date ¦ इवेंट की तारीख पर खाली
Full ¦ फ़ुल
Full Box ¦ फ़ुल बॉक्स
Half Box ¦ हाफ़ बॉक्स
U Truss ¦ U ट्रस
Full — no space left ¦ भरा — जगह नहीं बची
no space left ¦ जगह नहीं बची
Function ¦ फ़ंक्शन
H ft ¦ ऊँचाई ft
Height ¦ ऊँचाई
Length ¦ लंबाई
Heavy items ( ¦ भारी सामान (
Hide how this crew number was calculated ¦ क्रू की गिनती छिपाएँ
How this crew number was calculated ¦ यह क्रू संख्या कैसे निकली
How this day's crew was calculated ¦ इस दिन का क्रू कैसे निकला
How this line's total was worked out ¦ इस लाइन का कुल कैसे निकला
How this quantity builds up ¦ यह मात्रा कैसे बनी
How the artificial cost is derived ¦ आर्टिफ़िशियल लागत कैसे निकली
How each row reads: ¦ हर लाइन ऐसे पढ़ें:
Hide the kit's contents ¦ किट का सामान छिपाएँ
Show what is inside this kit ¦ इस किट के अंदर क्या है देखें
Inventory blocked for ¦ ब्लॉक सामान —
Item / Zone ¦ आइटम / ज़ोन
Kit parts, discounts and other adjustments ¦ किट पार्ट्स, डिस्काउंट और बाकी बदलाव
Labours ¦ लेबर
Line total ¦ लाइन का कुल
Manage fleet ¦ गाड़ियाँ संभालें
Manpower cost ¦ मैनपावर लागत
Method ¦ तरीका
Needed that day ¦ उस दिन चाहिए
Next month ¦ अगला महीना
Previous month ¦ पिछला महीना
No crew assigned to ¦ कोई क्रू नहीं लगा —
No crew on ¦ कोई क्रू नहीं —
no crew assigned ¦ कोई क्रू नहीं लगा
No income for this department in the current deal. ¦ इस डील में इस विभाग की कोई आमदनी नहीं।
No matching items today ¦ आज कोई मिलता आइटम नहीं
No sold events this month — page to another month ¦ इस महीने कोई सोल्ड इवेंट नहीं — दूसरा महीना देखें
No stock carpet can be used for this floor — the carpet is bought or hired outside stock ¦ इस फ़्लोर पर स्टॉक का कोई कारपेट नहीं लग सकता — कारपेट बाहर से खरीदा या किराए पर लिया गया है
None of the choices covers it ¦ कोई भी पसंद पूरी नहीं पड़ती
None of the choices covers this floor ¦ कोई भी पसंद इस फ़्लोर को पूरा नहीं करती
None of these is available — choose another carpet… ¦ इनमें से कोई उपलब्ध नहीं — दूसरा कारपेट चुनें…
None of these is available — choose another design… ¦ इनमें से कोई उपलब्ध नहीं — दूसरा डिज़ाइन चुनें…
Not available in the mandi? Swap it with another flower ¦ मंडी में नहीं मिला? दूसरे फूल से बदलें
Not decided yet ¦ अभी तय नहीं
Not logged yet ¦ अभी दर्ज नहीं
nothing logged yet ¦ अभी कुछ दर्ज नहीं
nothing yet ¦ अभी कुछ नहीं
Note added ¦ नोट जोड़ा
Nothing new to load: these pieces are already at the venue (standing from the day before, or shared with the largest function that day) ¦ नया कुछ लोड नहीं करना: ये पीस पहले से वेन्यू पर हैं (पिछले दिन से लगे हैं, या उस दिन के सबसे बड़े फ़ंक्शन के साथ साझा)
Nothing to paint on this event ¦ इस इवेंट में पेंट करने को कुछ नहीं
Old ¦ पुराना
Orange = already laid at this venue today for another event, so it can be reused. ¦ नारंगी = आज इस वेन्यू पर दूसरे इवेंट के लिए पहले से बिछा है, इसलिए दोबारा इस्तेमाल हो सकता है।
Already laid at this venue on this date for another event — it stays down, so it can be reused here ¦ इस तारीख को इस वेन्यू पर दूसरे इवेंट के लिए पहले से बिछा है — बिछा रहेगा, इसलिए यहाँ दोबारा इस्तेमाल हो सकता है
Over by ¦ ज़्यादा —
Physical footprint ¦ असल जगह
Pick an event first ¦ पहले इवेंट चुनें
Pick the carpet that goes down on this floor. ¦ इस फ़्लोर पर बिछने वाला कारपेट चुनें।
Pillars ¦ पिलर
Print the mandi shopping list (with photos) ¦ मंडी ख़रीद लिस्ट प्रिंट करें (फ़ोटो के साथ)
Rate × quantity ¦ रेट × मात्रा
Real Total ¦ असली कुल
Total Artificial ¦ कुल आर्टिफ़िशियल
Total Floral ¦ कुल फ़्लोरल
Reason / details (optional) — e.g. out of season, price too high ¦ वजह / जानकारी (ज़रूरी नहीं) — जैसे सीज़न नहीं, दाम बहुत ज़्यादा
Recipe / item ¦ रेसिपी / आइटम
Remove expense ¦ खर्च हटाएँ
Remove this colour ¦ यह रंग हटाएँ
Remove this colour? ¦ यह रंग हटाएँ?
Remove this crew type ¦ यह क्रू टाइप हटाएँ
Remove this row ¦ यह लाइन हटाएँ
Remove this row? ¦ यह लाइन हटाएँ?
remove this dihari ¦ यह दिहाड़ी हटाएँ
Repeat / standing / reuse discount ¦ रिपीट / पहले से लगा / दोबारा इस्तेमाल डिस्काउंट
Repeat zone: this fabric is already standing - nothing new is pulled from stock ¦ रिपीट ज़ोन: यह फ़ैब्रिक पहले से लगा है - स्टॉक से नया कुछ नहीं निकलेगा
Every zone is on ♻ Repeat — this fabric is already standing, so nothing new is pulled from stock. Each zone's colour is below. ¦ हर ज़ोन ♻ रिपीट पर है — यह फ़ैब्रिक पहले से लगा है, इसलिए स्टॉक से नया कुछ नहीं निकलेगा। हर ज़ोन का रंग नीचे है।
standing (♻ Repeat) ¦ पहले से लगा (♻ रिपीट)
already standing (♻ Repeat) ¦ पहले से लगा (♻ रिपीट)
Requires "Manage Manpower" ¦ "Manage Manpower" की इजाज़त चाहिए
Rest of ¦ बाकी —
Reused ¦ दोबारा इस्तेमाल
Revert to the dept head's planned crew ¦ विभाग हेड के प्लान वाले क्रू पर वापस
Sales has not picked a carpet ¦ सेल्स ने कारपेट नहीं चुना
Sales named up to four designs for each of these. Check what is free on the day and choose the one design used for the whole quantity. ¦ सेल्स ने हर एक के लिए चार तक डिज़ाइन बताए हैं। उस दिन क्या खाली है देखें और पूरी मात्रा के लिए एक डिज़ाइन चुनें।
Sales' 1st choice is used unless you choose another carpet below ¦ सेल्स की पहली पसंद लगेगी, जब तक आप नीचे दूसरा कारपेट न चुनें
Sales' 1st choice is used unless you choose another design ¦ सेल्स की पहली पसंद लगेगी, जब तक आप दूसरा डिज़ाइन न चुनें
Same as qty — nothing to net for this item. ¦ मात्रा जितना ही — इस आइटम में घटाने को कुछ नहीं।
Set by ¦ सेट किया
Share of project ¦ प्रोजेक्ट में हिस्सा
Studio plan: ¦ स्टूडियो प्लान:
Sub-category ¦ सब-कैटेगरी
Supervisors ¦ सुपरवाइज़र
Syncing planning… ¦ प्लानिंग सिंक हो रही है…
Syncing this event… ¦ यह इवेंट सिंक हो रहा है…
Sync this event ¦ यह इवेंट सिंक करें
Sync planning ¦ प्लानिंग सिंक करें
Dispatched by ¦ भेजने वाला
Load Deal Check details ¦ डील चेक की जानकारी लाएँ
The whole event needs ¦ पूरे इवेंट को चाहिए
To load ¦ लोड करना है
Today's ¦ आज का
Total dihari ¦ कुल दिहाड़ी
Total from inventory ¦ इन्वेंटरी से कुल
Truck ¦ ट्रक
Truss Labour needed ¦ ट्रस लेबर चाहिए
Undo this day's hand edits (shifts, per-shift crew, day crew) and go back to the system plan ¦ इस दिन के हाथ से किए बदलाव हटाएँ और सिस्टम प्लान पर वापस जाएँ
Undo your edits — restore the system's original mandi plan from Deal Check ¦ अपने बदलाव हटाएँ — डील चेक वाला असली मंडी प्लान वापस लाएँ
Upcoming events short on fabric — order ahead ¦ आने वाले इवेंट में फ़ैब्रिक कम — पहले से मंगाएँ
upcoming fabric shortfall ¦ आने वाली फ़ैब्रिक की कमी
Use on all ¦ सब पर लगाएँ
What ¦ क्या
Which flower was bought instead? It goes on this event's shopping list and into its Floral setup book. ¦ इसकी जगह कौन सा फूल खरीदा? यह इस इवेंट की ख़रीद लिस्ट और फ़्लोरल सेटअप बुक में जाएगा।
Wrap ¦ रैप
Wrap: ¦ रैप:
wrap only ¦ सिर्फ़ रैप
to wrap ¦ रैप के लिए
across ¦ में
actual logged ¦ असल दर्ज
as planned ¦ प्लान के हिसाब से
beam segment ¦ बीम सेगमेंट
booked for the whole event, not by day — see All functions. ¦ पूरे इवेंट के लिए बुक, दिन के हिसाब से नहीं — सभी फ़ंक्शन देखें।
not in any of this function's zones (production, fabric and the like) — see All functions. ¦ इस फ़ंक्शन के किसी ज़ोन में नहीं (प्रोडक्शन, फ़ैब्रिक वगैरह) — सभी फ़ंक्शन देखें।
cannot be made — pick another item in Build ¦ नहीं बन सकता — बिल्ड में दूसरा आइटम चुनें
out of stock — can't be made in production, pick an alternative in Build ¦ स्टॉक ख़त्म — प्रोडक्शन में नहीं बन सकता, बिल्ड में दूसरा चुनें
short of stock — priced at cost, chase or produce ¦ स्टॉक कम — लागत पर लगाया, मंगाएँ या बनवाएँ
crew line ¦ क्रू लाइन
crew × dihari shifts ¦ क्रू × दिहाड़ी शिफ़्ट
crew × shifts, all days ¦ क्रू × शिफ़्ट, सभी दिन
decided ¦ तय
departments ¦ विभाग
event day ¦ इवेंट का दिन
expected ¦ उम्मीद
floors ¦ फ़्लोर
for the canopy ¦ कैनोपी के लिए
found in inventory. ¦ इन्वेंटरी में मिला।
head ¦ हेड
held for ¦ रखा गया —
here ¦ यहाँ
in stock ¦ स्टॉक में
incl. ¦ शामिल
incl. kit ¦ किट शामिल
inventory ¦ इन्वेंटरी
items ¦ आइटम
joint ¦ जॉइंट
labourer ¦ लेबर
loaded ¦ लोड हुआ
load this item on this truck ¦ यह आइटम इस ट्रक पर लोड करें
needed ¦ चाहिए
needed this day ¦ इस दिन चाहिए
needed across today's whole event (shared by every department) ¦ आज पूरे इवेंट में चाहिए (सभी विभाग साझा)
no date ¦ तारीख नहीं
no item mapped ¦ कोई आइटम जुड़ा नहीं
no labour on this booking ¦ इस बुकिंग पर कोई लेबर नहीं
no truck capacity set — not counted. Set it in Planning → 🚚 Truck. ¦ ट्रक क्षमता सेट नहीं — गिना नहीं गया। प्लानिंग → 🚚 ट्रक में सेट करें।
no vehicle yet ¦ अभी कोई गाड़ी नहीं
outside vehicle? ¦ बाहर की गाड़ी?
not costed as florals ¦ फ़्लोरल में नहीं गिना
one team, whole event ¦ एक टीम, पूरा इवेंट
only ¦ सिर्फ़
only the biggest applies ¦ सिर्फ़ सबसे बड़ा लगेगा
part of ¦ हिस्सा —
pending (not yet applied in Studio) ¦ बाकी (स्टूडियो में अभी लागू नहीं)
per truck ¦ प्रति ट्रक
piece ¦ पीस
plan by ¦ प्लान —
real spend logged ¦ असल खर्च दर्ज
recent changes ¦ हाल के बदलाव
same day ¦ उसी दिन
sold event ¦ सोल्ड इवेंट
stock ¦ स्टॉक
summed across departments ¦ सभी विभागों का जोड़
swapped in for ¦ की जगह लगाया —
the event date ¦ इवेंट की तारीख
this event ¦ यह इवेंट
this function ¦ यह फ़ंक्शन
to be made or bought ¦ बनवाना या खरीदना है
to put up → ¦ लगाने के लिए →
truck set ¦ ट्रक सेट
was available) ¦ उपलब्ध था)
where each item goes after ¦ बाद में हर आइटम कहाँ जाएगा
whole ¦ पूरा
worked out by Deal Check ¦ डील चेक ने निकाला
every crew type ¦ हर क्रू टाइप
minimum crew this venue always requires ¦ इस वेन्यू पर हमेशा चाहिए कम से कम क्रू
is earning off this deal ¦ इस डील से कमा रहा है
attention · ¦ ध्यान दें ·
kept on-site whenever this role is needed anywhere in the booking. ¦ जब भी बुकिंग में इस काम की ज़रूरत हो, साइट पर रखा जाता है।
· +1 dismantle day ¦ · +1 डिसमेंटल दिन
· at least ¦ · कम से कम
· editable ¦ · बदल सकते हैं
· free on ¦ · खाली —
· needs ¦ · चाहिए
· new stock ¦ · नया स्टॉक
· no fabric ¦ · फ़ैब्रिक नहीं
· picked in Planning, not one of sales' choices ¦ · प्लानिंग में चुना, सेल्स की पसंद में से नहीं
· pillars, beams, fabric ¦ · पिलर, बीम, फ़ैब्रिक
· tap to pick ¦ · चुनने के लिए टैप करें
· tap to remove ¦ · हटाने के लिए टैप करें
· too many ¦ · बहुत ज़्यादा
— Department Income ¦ — विभाग की आमदनी
— blocked inventory, how it adds up ¦ — ब्लॉक सामान, कैसे जुड़ा
— no crew set for this day ¦ — इस दिन का क्रू सेट नहीं
— order ahead ¦ — पहले से मंगाएँ
— re-sync Deal Check in Studio to bring it up to date. ¦ — अपडेट करने के लिए स्टूडियो में डील चेक दोबारा सिंक करें।
— reusable ¦ — दोबारा इस्तेमाल लायक
— the same people cover every function that day. ¦ — उस दिन हर फ़ंक्शन यही लोग संभालते हैं।
→ at least ¦ → कम से कम
→ bought as ¦ → खरीदा गया
→ rounded up ¦ → ऊपर पूरा किया
→ rounded up = ¦ → ऊपर पूरा किया =
→ rounded up to ¦ → ऊपर पूरा करके
↺ Back to plan ¦ ↺ प्लान पर वापस
↺ reset ¦ ↺ रीसेट
In use at this venue today: ¦ आज इस वेन्यू पर इस्तेमाल में:
In use here: ¦ यहाँ इस्तेमाल में:
⏮️ −1 setup — full crew staged early (peak of all functions). ¦ ⏮️ −1 सेटअप — पूरा क्रू पहले से (सभी फ़ंक्शन का सबसे ज़्यादा)।
⏸️ gap day — crew carried from the previous day. ¦ ⏸️ खाली दिन — क्रू पिछले दिन से जारी।
🧹 dismantle day — crew carried from the event. ¦ 🧹 डिसमेंटल दिन — क्रू इवेंट से जारी।
rule ¦ नियम
Over ¦ ज़्यादा
Under ¦ कम
Changed since you last looked · ¦ पिछली बार देखने के बाद बदला ·
What makes up this total ¦ यह कुल किससे बना है
Breakdown ¦ ब्रेकडाउन
From Deal Check · ¦ डील चेक से ·
Inventory rental ¦ इन्वेंटरी किराया
rental of this department's items in the deal ¦ डील में इस डिपार्टमेंट के आइटम का किराया
own stock · also on Inventory blocked ¦ अपना स्टॉक · इन्वेंटरी ब्लॉक्ड में भी
crew as in Planning ¦ प्लानिंग वाला क्रू
Other / rounding ¦ बाकी / राउंडिंग
Deal changed since you last looked · Studio plan ¦ पिछली बार देखने के बाद डील बदली · स्टूडियो प्लान
Deal changed since you last looked ¦ पिछली बार देखने के बाद डील बदली
Situation multiplier: none applies ¦ सिचुएशन मल्टीप्लायर: कोई नहीं
Situation multiplier × ¦ सिचुएशन मल्टीप्लायर ×
Decided: arranged separately (not from stock) ¦ तय: अलग से इंतज़ाम (स्टॉक से नहीं)
all sourced ¦ सब मिल गया
Add flower — type e.g. 'mu' for Muraya (from Mandi Prices) ¦ फूल जोड़ें — जैसे मुराया के लिए 'mu' लिखें (मंडी रेट से)
Deal Check · Florals tab ¦ डील चेक · फ़्लोरल टैब
Artificial bunches ¦ आर्टिफ़िशियल गुच्छे
Paint work ¦ पेंट का काम
Department Income ¦ विभाग की आमदनी
Day-wise plan ¦ दिन के हिसाब से प्लान
All ¦ सभी
Direct from inventory ¦ सीधे इन्वेंटरी से
Mapped substitutes ¦ जुड़े विकल्प
Artificial for ¦ असली फूल की जगह
pick colour ¦ रंग चुनें
Colour to buy for ¦ किस रंग का ख़रीदना है:
Deal Check picked ¦ डील चेक ने चुना
changed by ¦ बदला
Back to Deal Check's colour ¦ डील चेक वाला रंग वापस
No colours set for this flower in Flowers → Mandi Prices. ¦ इस फूल के रंग फ़्लावर्स → मंडी प्राइसेज़ में सेट नहीं हैं।
New in the plan — not bought yet ¦ प्लान में नया — अभी ख़रीदा नहीं
in artificial total ¦ आर्टिफ़िशियल कुल में
live from Build ¦ बिल्ड से लाइव
Real flower (mandi) ¦ असली फूल (मंडी)
Artificial item (inventory) ¦ आर्टिफ़िशियल सामान (इन्वेंटरी)
Pieces per unit ¦ एक यूनिट में पीस
Deal Check & Planning cost ¦ डील चेक और प्लानिंग की लागत
Art ₹/Unit (Mandi tab, live) ¦ आर्टिफ़िशियल ₹/यूनिट (मंडी टैब, लाइव)
Mandi price ¦ मंडी रेट
Rental price ¦ किराया
In stock ¦ स्टॉक में
Colours ¦ रंग
Pieces / unit ¦ पीस / यूनिट
Full details ¦ पूरी जानकारी
Open full size ¦ पूरा बड़ा खोलें
Not in the mandi — swapped with ¦ मंडी में नहीं — बदला गया —
Bought instead of ¦ इसकी जगह खरीदा —
Which truck is carrying this to ¦ कौन सा ट्रक इसे ले जा रहा है —
Greens: ¦ ग्रीन्स:
Greens ¦ ग्रीन्स
Free ¦ खाली
free ¦ खाली
Short for this date — only ¦ इस तारीख पर कम — सिर्फ़
Short on this date — only ¦ इस तारीख पर कम — सिर्फ़
Nothing new to load on ¦ नया कुछ लोड नहीं —
Loaded on ¦ लोड हुआ —
already at the venue from the day before ¦ पिछले दिन से वेन्यू पर पहले से
what is not already standing at the venue from the day before ¦ जो पिछले दिन से वेन्यू पर पहले से नहीं लगा
On this truck ¦ इस ट्रक पर
extra on this truck ¦ इस ट्रक पर अतिरिक्त
move items to another truck ¦ सामान दूसरे ट्रक पर डालें
of this truck ¦ इस ट्रक का
Enlarge photo of ¦ फ़ोटो बड़ी करें —
Stop recording ¦ रिकॉर्डिंग रोकें
Swapped with ¦ बदला गया —
departments on this event ¦ विभाग इस इवेंट में
dihari across the event ¦ दिहाड़ी पूरे इवेंट में
free · covers it ¦ खाली · पूरा पड़ता है
free · short ¦ खाली · कम
sqft free ¦ वर्ग फुट खाली
sqft free · covers it ¦ वर्ग फुट खाली · पूरा पड़ता है
sqft free · short ¦ वर्ग फुट खाली · कम
covers it ¦ पूरा पड़ता है
sqft laid ¦ वर्ग फुट बिछा
sqft together ¦ वर्ग फुट मिलाकर
gap day(s) ¦ खाली दिन
will be laid on this floor. ¦ इस फ़्लोर पर बिछेगा।
will be used for this ¦ इसके लिए इस्तेमाल होगा
booked by ¦ बुक किया
last edited by ¦ आख़िरी बदलाव
click to change or remove ¦ बदलने या हटाने के लिए क्लिक करें
tap to see it larger ¦ बड़ा देखने के लिए टैप करें
they do not stack ¦ ये जुड़ते नहीं
Decided: ¦ तय:
Loaded on this truck ¦ इस ट्रक पर लोड हुआ
1st choice (default): ¦ पहली पसंद (डिफ़ॉल्ट):
to load ¦ लोड करना है
at production cost ¦ प्रोडक्शन लागत पर
the biggest of ¦ सबसे बड़ा —
the event needs ¦ इवेंट को चाहिए
floors need ¦ फ़्लोर को चाहिए
the floor needs ¦ फ़्लोर को चाहिए
the element needs ¦ एलिमेंट को चाहिए
Part of ¦ हिस्सा —
for purchase ¦ ख़रीद के लिए
sales picked ¦ सेल्स ने चुने
on every floor that has it as a choice and is not decided yet ¦ हर उस फ़्लोर पर जहाँ यह पसंद में है और अभी तय नहीं
on every item that has it as a choice and is not decided yet ¦ हर उस आइटम पर जहाँ यह पसंद में है और अभी तय नहीं
in stock can be used for this element — the pieces are bought, hired or made outside stock ¦ स्टॉक में से इस एलिमेंट के लिए लग सकते हैं — पीस बाहर से खरीदे, किराए पर लिए या बनवाए गए हैं
adds up ¦ जुड़ता है
Deal Check breakdown — ¦ डील चेक ब्रेकडाउन —
Per-element breakdown ( ¦ हर एलिमेंट का ब्रेकडाउन (
Floral preference for ¦ फ़्लोरल पसंद —
Real flower mandi list ( ¦ असली फूलों की मंडी लिस्ट (
Print jobs · ¦ प्रिंट के काम ·
Shortfall on ¦ कमी —
Today = busiest function = ¦ आज = सबसे बड़ा फ़ंक्शन =
Crew never drops mid-event, only grows — each day keeps the biggest need so far: ¦ क्रू इवेंट के बीच कम नहीं होता, सिर्फ़ बढ़ता है — हर दिन अब तक की सबसे बड़ी ज़रूरत रखता है:
Crew × shift count is a rough guide — when a day's shifts carry different crew, the dihari figure is the real total. ¦ क्रू × शिफ़्ट सिर्फ़ अंदाज़ा है — जब दिन की शिफ़्टों में अलग क्रू हो, तो दिहाड़ी वाला आंकड़ा असली कुल है।
Every department's crew on this booking — labours, supervisors and the rest ¦ इस बुकिंग पर हर विभाग का क्रू — लेबर, सुपरवाइज़र और बाकी
Per-shift crew counts differ this day, so the total is the sum of each shift's own count, not crew × shifts. ¦ इस दिन हर शिफ़्ट का क्रू अलग है, इसलिए कुल हर शिफ़्ट की गिनती का जोड़ है, क्रू × शिफ़्ट नहीं।
Total dihari held (crew × shifts across all days) — matches the plan until you edit it by day/shift ¦ कुल दिहाड़ी (सभी दिनों में क्रू × शिफ़्ट) — जब तक आप दिन/शिफ़्ट से न बदलें, प्लान से मिलती है
This day's exact fractional crew share, before rounding for display — the total is summed from this, not from the rounded number. ¦ इस दिन का सटीक क्रू हिस्सा, गोल करने से पहले — कुल इसी से जुड़ता है, गोल संख्या से नहीं।
This event was synced before the step-by-step breakdown existed — sync it to see base rent, date factor and discounts separately. ¦ यह इवेंट स्टेप-बाय-स्टेप ब्रेकडाउन आने से पहले सिंक हुआ था — बेस किराया, तारीख फ़ैक्टर और डिस्काउंट अलग देखने के लिए दोबारा सिंक करें।
Included in Total Artificial above — manufactured pieces charged in full, so the real/artificial blend does not scale them. ¦ ऊपर कुल आर्टिफ़िशियल में शामिल — बनाए गए पीस पूरे दाम पर, इसलिए असली/आर्टिफ़िशियल मिक्स इन पर नहीं लगता।
An item is listed here once a colour other than its own is picked for it in Studio's Build. ¦ कोई आइटम यहाँ तब दिखता है जब स्टूडियो बिल्ड में उसके अपने रंग के अलावा कोई रंग चुना जाए।
Add these to the Rate Card under “florals” to price them from a flower recipe. Until then they bill as rental. ¦ फूलों की रेसिपी से दाम लगाने के लिए इन्हें रेट कार्ड में “florals” में जोड़ें। तब तक ये किराए पर बिल होंगे।
Averaged across functions — a reused unit's repeat-discounted rate blends with a fresh unit's full rate. ¦ सभी फ़ंक्शन का औसत — दोबारा इस्तेमाल वाले पीस का रिपीट डिस्काउंट रेट नए पीस के पूरे रेट के साथ मिलता है।
Raw qty billed per function, summed with no cross-function reuse credit — this is the billing basis the averaged rate is derived from. ¦ हर फ़ंक्शन की बिल मात्रा, बिना दोबारा इस्तेमाल की छूट के जोड़ी — औसत रेट इसी से निकलता है।
Rounded up to cover today's overall décor workload — ¦ आज के पूरे डेकोर काम के लिए ऊपर पूरा किया —
Studio's manpower plan was made for ¦ स्टूडियो का मैनपावर प्लान बना था —
item(s) — not enough assigned from any source. Check with the dept head / production house. ¦ आइटम — किसी भी जगह से पूरा नहीं लगा। विभाग हेड / प्रोडक्शन हाउस से बात करें।
for this event — matches the ₹0 income card. Add a crew type below if you need one. ¦ इस इवेंट के लिए — ₹0 आमदनी कार्ड से मिलता है। ज़रूरत हो तो नीचे क्रू टाइप जोड़ें।
Not tied to one date (kit parts, truss, platform, carpet, print, production or buying lines, or a function with no date) ¦ किसी एक तारीख से नहीं जुड़ा (किट पार्ट्स, ट्रस, प्लेटफ़ॉर्म, कारपेट, प्रिंट, प्रोडक्शन या ख़रीद, या बिना तारीख का फ़ंक्शन)
Not tied to one date: kit parts, truss, platform, carpet, print, production and buying lines, or a function with no date ¦ किसी एक तारीख से नहीं जुड़ा: किट पार्ट्स, ट्रस, प्लेटफ़ॉर्म, कारपेट, प्रिंट, प्रोडक्शन और ख़रीद, या बिना तारीख का फ़ंक्शन
One event-wide team, split across departments by their usage or income share. Each department's figure below is its share, with its own edits. ¦ पूरे इवेंट की एक टीम, जो विभागों में उनके इस्तेमाल या आमदनी के हिस्से से बँटती है। नीचे हर विभाग का आंकड़ा उसका हिस्सा है, उसके अपने बदलाव के साथ।
Total available counts Old + New stock. Update live quantities in Planning → Fabric Stock after each washing cycle. ¦ कुल उपलब्ध में पुराना + नया स्टॉक गिना है। हर धुलाई के बाद प्लानिंग → फ़ैब्रिक स्टॉक में मात्रा अपडेट करें।
The crew plan changed since you last opened it — the deal was edited in Studio (an item added or removed, a rate or a multiplier): ¦ पिछली बार खोलने के बाद क्रू प्लान बदला — स्टूडियो में डील बदली गई (आइटम जोड़ा या हटाया, रेट या मल्टीप्लायर):
The deal was edited in Studio since you last opened it (an item added or removed, a rate or a multiplier). Studio plan: ¦ पिछली बार खोलने के बाद स्टूडियो में डील बदली गई (आइटम जोड़ा या हटाया, रेट या मल्टीप्लायर)। स्टूडियो प्लान:
The deal was edited in Studio since you last opened it (an item added or removed, a rate or a multiplier). The crew below already includes the change. It is marked as seen now. ¦ पिछली बार खोलने के बाद स्टूडियो में डील बदली गई (आइटम जोड़ा या हटाया, रेट या मल्टीप्लायर)। नीचे के क्रू में यह बदलाव जुड़ चुका है। इसे देखा हुआ मान लिया गया है।
Crew cost ¦ क्रू की लागत
You set ¦ आपने सेट किया
). The crew below is costed the Planning way, so its total can differ. It is marked as seen now. ¦ )। नीचे का क्रू प्लानिंग के हिसाब से है, इसलिए कुल अलग हो सकता है। इसे देखा हुआ मान लिया गया है।
Nobody's gone shopping yet — the numbers below are just the plan shown as a starting point. Edit a row once the real mandi purchase happens; ¦ अभी कोई ख़रीद पर नहीं गया — नीचे के आंकड़े सिर्फ़ प्लान हैं। असली मंडी ख़रीद के बाद लाइन बदलें;
needed for this ¦ इसके लिए चाहिए
Changed in the last 48 hours ¦ पिछले 48 घंटों में बदलाव
Changed in the last 48 h ¦ पिछले 48 घंटों में बदला
Older changes → Activity log ¦ पुराने बदलाव → एक्टिविटी लॉग
just now ¦ अभी-अभी
min ago ¦ मिनट पहले
hr ago ¦ घंटा पहले
hrs ago ¦ घंटे पहले
days ago ¦ दिन पहले
Carpet plan ¦ कार्पेट प्लान
My events ¦ मेरे इवेंट
Show every event ¦ सभी इवेंट दिखाएँ
All departments PDF ¦ सभी विभागों की PDF
Floral PDF ¦ फ्लोरल PDF
Manpower plan updated ¦ मैनपावर प्लान बदला
Show only the functions at the venues you are fixed at (and events you are the Site Supervisor of) ¦ सिर्फ़ वही फ़ंक्शन दिखाएँ जो आपके वेन्यू पर हैं (और वे इवेंट जिनके आप साइट सुपरवाइज़र हैं)
Showing only the functions at your venues (and events you are the Site Supervisor of) - tap to show every event ¦ सिर्फ़ आपके वेन्यू के फ़ंक्शन दिख रहे हैं (और वे इवेंट जिनके आप साइट सुपरवाइज़र हैं) - सभी इवेंट देखने के लिए दबाएँ
Your login is not on the Site Supervisor list (Admin → Settings → Supervisors) with this name / phone number - ask the admin to add you. ¦ आपका लॉगिन साइट सुपरवाइज़र की लिस्ट (Admin → Settings → Supervisors) में इस नाम / फ़ोन नंबर से नहीं है - एडमिन से जुड़वाएँ।
No functions at your venues this month, and none you are the Site Supervisor of - page to another month. ¦ इस महीने आपके वेन्यू पर कोई फ़ंक्शन नहीं है, और कोई इवेंट आपके नाम पर नहीं - दूसरे महीने पर जाएँ।
+ Add supervisor ¦ + सुपरवाइज़र जोड़ें
Loading your venues… ¦ आपके वेन्यू लोड हो रहे हैं…
Who's bringing what, on which truck ¦ कौन क्या ला रहा है, किस ट्रक पर
Dismantle & return ¦ डिसमेंटल और वापसी
Dismantle ¦ डिसमेंटल
✓ Everything routed ¦ ✓ सब भेज दिया
Nothing to route for this event ¦ इस इवेंट में भेजने को कुछ नहीं
🏭 To production house ¦ 🏭 प्रोडक्शन हाउस को
↪️ Going ¦ ↪️ जा रहा है
Open ¦ खोलें
Pick a truck first ¦ पहले ट्रक चुनें
Coming from another site ¦ दूसरी साइट से आ रहा है
🚚 Dispatch ¦ 🚚 डिस्पैच करें
🖨 Print challan ¦ 🖨 चालान प्रिंट करें
+ Add truck ¦ + ट्रक जोड़ें
Trucks to ¦ के लिए ट्रक
Undo ¦ वापस करें
↶ Undo all ¦ ↶ सब वापस करें
✓ Routed ¦ ✓ भेज दिया
＋ Extra sent ¦ ＋ अतिरिक्त भेजा
⏳ Stays for later ¦ ⏳ बाद के लिए रुका
🏭 Production house ¦ 🏭 प्रोडक्शन हाउस
view only ¦ सिर्फ़ देखने के लिए
Locked — this truck is loaded. A different vehicle? Use “+ Add truck”. ¦ लॉक — इस ट्रक पर सामान लद चुका है। दूसरी गाड़ी है? “+ Add truck” से नया ट्रक बनाएँ।
add phone · 10 digits ¦ फ़ोन जोड़ें · 10 अंक
Already at the venue · not loaded ¦ पहले से वेन्यू पर · लोड नहीं होगा
Fixed stock standing there, set to Repeat in the build, or FOC ¦ वेन्यू पर पहले से लगा स्टॉक, बिल्ड में Repeat, या FOC
Liza, velvet and masking - tap one for its colours and zones ¦ लीज़ा, वेलवेट और मास्किंग - रंग और ज़ोन देखने के लिए दबाएँ
🧵 Fabric plan ¦ 🧵 फ़ैब्रिक प्लान
Liza, velvet curtains and wall masking for this event - tap one for its colours and zones. ¦ इस इवेंट के लिए लीज़ा, वेलवेट पर्दे और वॉल मास्किंग - रंग और ज़ोन देखने के लिए किसी एक को दबाएँ।
Added on truck · not in the deal ¦ ट्रक पर जोड़ा · डील में नहीं
extra, added on truck ¦ एक्स्ट्रा, ट्रक पर जोड़ा
Not in Planning's list now — loaded before a change ¦ अब प्लानिंग की लिस्ट में नहीं — बदलाव से पहले लदा था
Still loading ¦ अभी लद रहा है
Trucks & challans ¦ ट्रक और चालान
Each trip's challan - every department's items on it ¦ हर ट्रिप का चालान - उस पर हर डिपार्टमेंट का सामान
Print challan ¦ चालान प्रिंट करें
Only an Admin can change rates ¦ रेट सिर्फ़ एडमिन बदल सकता है
All functions ¦ सभी फ़ंक्शन
Showing this function's crew: its own day, the setup day before it and the dismantle day after it. ¦ इस फ़ंक्शन का स्टाफ़: उसका अपना दिन, उससे पहले का सेटअप दिन और बाद का डिसमेंटल दिन।
No crew planned for this function's days. ¦ इस फ़ंक्शन के दिनों के लिए कोई स्टाफ़ प्लान नहीं है।
not on a truck ¦ किसी ट्रक पर नहीं
Essentials on this truck ¦ इस ट्रक पर ज़रूरी सामान
Loading photo… ¦ फ़ोटो खुल रही है…
Your internet dropped while the page was loading ¦ पेज लोड होते समय इंटरनेट बंद हो गया
Check the connection, then press Reload. ¦ इंटरनेट देखें, फिर Reload दबाएँ।
Your login has expired ¦ आपका लॉगिन ख़त्म हो गया है
Log in again to keep working. ¦ काम जारी रखने के लिए दोबारा लॉगिन करें।
The server is busy right now ¦ सर्वर अभी व्यस्त है
Wait a minute, then press Reload. ¦ एक मिनट रुकें, फिर Reload दबाएँ।
Some data didn't load ¦ कुछ डेटा लोड नहीं हुआ
Press Reload to try again. ¦ दोबारा कोशिश करने के लिए Reload दबाएँ।
Not saved: your internet dropped ¦ सेव नहीं हुआ: इंटरनेट बंद हो गया
Your change is kept here. Press Retry when you are back online. ¦ आपका बदलाव यहीं रखा है। इंटरनेट आने पर Retry दबाएँ।
Not saved: your login has expired ¦ सेव नहीं हुआ: लॉगिन ख़त्म हो गया
Log in again, then make the change once more. ¦ दोबारा लॉगिन करें, फिर बदलाव एक बार और करें।
Not saved: the server is busy ¦ सेव नहीं हुआ: सर्वर व्यस्त है
Your change is kept here. Press Retry in a minute. ¦ आपका बदलाव यहीं रखा है। एक मिनट बाद Retry दबाएँ।
A change couldn't be saved ¦ एक बदलाव सेव नहीं हो सका
Press Retry. If it keeps failing, reload the page. ¦ Retry दबाएँ। फिर भी न हो तो पेज रीलोड करें।
Log in again ¦ दोबारा लॉगिन करें
Hide details ¦ विवरण छिपाएँ
Manage People ¦ लोगों को मैनेज करें
Manage people ¦ लोगों को मैनेज करें
Department heads, supervisors and labours. Staff log in and punch themselves; labours are punched by a supervisor. ¦ विभाग प्रमुख, सुपरवाइज़र और लेबर। स्टाफ़ ख़ुद लॉगिन करके पंच करता है; लेबर को सुपरवाइज़र पंच करता है।
Add labour ¦ लेबर जोड़ें
Add staff ¦ स्टाफ़ जोड़ें
Import sheet ¦ शीट से जोड़ें
Everyone ¦ सभी
Staff ¦ स्टाफ़
Labour ¦ लेबर
New labour ¦ नया लेबर
New staff login ¦ नया स्टाफ़ लॉगिन
Make login ¦ लॉगिन बनाएँ
No department ¦ कोई विभाग नहीं
Needs a look: ¦ ध्यान दें:
Nobody matches these filters. ¦ इन फ़िल्टर से कोई नहीं मिला।
Can log in ¦ लॉगिन कर सकते हैं
Search name, phone, username or role… ¦ नाम, फ़ोन, यूज़रनेम या रोल खोजें…
Carried, not blocked. Only what is added here goes on this truck's challan. ¦ साथ ले जाते हैं, ब्लॉक नहीं। जो यहाँ जोड़ेंगे, वही इस ट्रक के चालान पर आएगा।
Take off this truck ¦ इस ट्रक से हटाएँ
Carried, not blocked. Only what is set here goes on this truck's challan. ¦ साथ ले जाते हैं, ब्लॉक नहीं। जो यहाँ भरेंगे, वही इस ट्रक के चालान पर आएगा।
Remove from the essentials list ¦ ज़रूरी सामान की सूची से हटाएँ
Add an essential, e.g. ladder ¦ ज़रूरी सामान जोड़ें, जैसे सीढ़ी
Carried, not blocked. Saved for every ¦ साथ ले जाते हैं, ब्लॉक नहीं। हर
event. ¦ इवेंट के लिए सेव।
Set how many go on each truck inside that truck above. ¦ हर ट्रक पर कितने जाएँगे, ऊपर उसी ट्रक के अंदर भरें।
Not on a truck ¦ किसी ट्रक पर नहीं
Pick the truck ¦ ट्रक चुनें
This trip has left - it can't be changed ¦ यह ट्रिप निकल चुकी है - अब बदल नहीं सकते
Add a truck (vehicle, driver, phone) in Truck Planning first. ¦ पहले ट्रक प्लानिंग में ट्रक जोड़ें (गाड़ी नंबर, ड्राइवर, फ़ोन)।
On trucks (set on each trip above) ¦ ट्रकों पर (ऊपर हर ट्रिप में सेट करें)
Essentials on this trip ¦ इस ट्रिप पर ज़रूरी सामान
(on another trip) ¦ (दूसरी ट्रिप पर)
Already on another trip ¦ पहले से दूसरी ट्रिप पर
Changed in the 48 hours before the event ¦ इवेंट से पहले के 48 घंटों में बदला
in the Inventory blocked tile ¦ इन्वेंटरी ब्लॉक्ड टाइल के कुल में शामिल
Replaced ¦ बदला गया
Removed ¦ हटाया गया
Swapped out ¦ बदलकर हटाया गया
Quantity cut ¦ मात्रा घटाई गई
no rental ¦ कोई किराया नहीं
This venue is not assigned to you ¦ यह वेन्यू आपको असाइन नहीं है
Ask Planning to add you as this event's site supervisor if you should receive it. ¦ अगर इसका सामान आपको लेना है, तो प्लानिंग से कहें कि आपको इस इवेंट का साइट सुपरवाइज़र जोड़ें।
None of this event's functions are yours to receive. ¦ इस इवेंट का कोई फ़ंक्शन आपके ज़िम्मे नहीं है।
Send this trip to another function? ¦ यह ट्रिप दूसरे फ़ंक्शन में भेजें?
The items already loaded stay on the truck. Anything the new function does not need gets a mark. ¦ जो सामान लद चुका है वह ट्रक पर ही रहेगा। जो नए फ़ंक्शन में नहीं चाहिए, उस पर निशान लग जाएगा।
Take this trip off this function? ¦ यह ट्रिप इस फ़ंक्शन से हटाएँ?
The items already loaded stay on the truck. The trip will count for every function until a function is picked. ¦ जो सामान लद चुका है वह ट्रक पर ही रहेगा। जब तक फ़ंक्शन न चुना जाए, यह ट्रिप हर फ़ंक्शन में गिनी जाएगी।
Send this trip to all functions? ¦ यह ट्रिप सभी फ़ंक्शन के लिए करें?
The items already loaded stay on the truck. The trip will count for every function. ¦ जो सामान लद चुका है वह ट्रक पर ही रहेगा। यह ट्रिप हर फ़ंक्शन में गिनी जाएगी।
Change ¦ बदलें
Remove ¦ हटाएँ
not tied to one function - the whole event's ¦ किसी एक फ़ंक्शन का नहीं - पूरे इवेंट का
loaded here, but not this function's item ¦ यहाँ लदा है, पर इस फ़ंक्शन का सामान नहीं
Pick where this trip goes (Goes to, above) to see that function's items. ¦ उस फ़ंक्शन का सामान देखने के लिए ऊपर "कहाँ जाएगा" में चुनें कि यह ट्रिप कहाँ जाएगी।
Repeat with nothing set up here before: ¦ यहाँ पहले कुछ नहीं लगा, फिर भी रिपीट:
its items are listed to bring. Ask sales to check the Repeat chips in Build. ¦ इसका सामान लाने की लिस्ट में है। सेल्स से बिल्ड में रिपीट चिप जाँचने को कहें।
Goes to: ¦ कहाँ जाएगा:
not set - pick one before Dispatch ¦ तय नहीं - डिस्पैच से पहले चुनें
Showing this function's items and the trips going to it. A trip with no destination set in Planning counts for every function. ¦ इस फ़ंक्शन का सामान और इसके लिए जाने वाली ट्रिप दिख रही हैं। जिस ट्रिप की मंज़िल प्लानिंग में तय नहीं, वह हर फ़ंक्शन में गिनी जाती है।
BLOCKED · NOT IN DEAL CHECK ¦ ब्लॉक है · डील चेक में नहीं
Blocked for this event in Inventory - not in Deal Check's list ¦ इन्वेंटरी में इस इवेंट के लिए ब्लॉक है - डील चेक की लिस्ट में नहीं
Only an Admin can change rates, the conversion factors and the In Build switch - you can update stock, photos and colours ¦ रेट, कन्वर्ज़न फ़ैक्टर और बिल्ड वाला स्विच सिर्फ़ एडमिन बदल सकता है - आप स्टॉक, फ़ोटो और रंग बदल सकते हैं
Delete this stock row? ¦ यह स्टॉक लाइन हटाएँ?
Its stock will no longer be counted. This cannot be undone. ¦ इसका स्टॉक अब नहीं गिना जाएगा। यह वापस नहीं होगा।
Yes, delete ¦ हाँ, हटाएँ
No ¦ नहीं
Delete this row ¦ यह लाइन हटाएँ
Rate history ¦ रेट का इतिहास
Who changed which rate, and when ¦ किसने कौन-सा रेट कब बदला
No rate changes recorded yet. Every change from now on shows here with the name of who made it. ¦ अभी कोई रेट बदलाव दर्ज नहीं है। अब से हर बदलाव यहाँ बदलने वाले के नाम के साथ दिखेगा।
Couldn't load the history. ¦ इतिहास लोड नहीं हो सका।
not saved ¦ सेव नहीं हुआ
₹0 - Old fabric is billed at nothing ¦ ₹0 - पुराने फ़ैब्रिक का कोई पैसा नहीं लग रहा
on the way ¦ रास्ते में
still loading ¦ अभी लद रहे हैं
arrival issues ¦ आने में दिक्कत
Loaded — a truck with items on it (or a trip gone) can't be removed ¦ लदा हुआ — जिस ट्रक पर सामान है (या ट्रिप निकल चुकी है) उसे हटाया नहीं जा सकता
Search guest name or venue… ¦ गेस्ट का नाम या वेन्यू खोजें…
No event matches this — try the guest's first name or the venue. ¦ कोई इवेंट नहीं मिला — गेस्ट का पहला नाम या वेन्यू लिखकर देखें।
— choose — ¦ — चुनें —
Fabric to buy for this event ¦ इस इवेंट के लिए खरीदना है फैब्रिक
Billed in Deal Check, more than the shelf holds — bought automatically, not blocked from stock ¦ डील चेक में बिल किया गया, स्टॉक से ज़्यादा — अपने आप खरीदा जाता है, स्टॉक से ब्लॉक नहीं
to buy ¦ खरीदना है
Not in Fabric Stock ¦ फैब्रिक स्टॉक में नहीं
Hidden in Build ¦ बिल्ड में छुपा हुआ
Adding to stock… ¦ स्टॉक में जोड़ा जा रहा है…
Not raised yet — the system raises it automatically while IMS is open ¦ अभी तक नहीं बनाया गया — IMS खुला रहने पर सिस्टम अपने आप बना देगा
Purchases for this event ¦ इस इवेंट की खरीदारी
whole event ¦ पूरा इवेंट
Loading platform sizes… ¦ प्लेटफ़ॉर्म साइज़ लोड हो रहे हैं…
Platform piece ¦ प्लेटफ़ॉर्म पीस
sqft each ¦ वर्ग फुट प्रति पीस
beyond Platform Config stock ¦ प्लेटफ़ॉर्म कॉन्फ़िग स्टॉक से ज़्यादा
size mix estimated ¦ साइज़ मिक्स अनुमानित
mixed thickness ¦ मिक्स मोटाई
Loaded here as sqft before piece loading started - kept as-is, not grown further ¦ यहाँ वर्ग फुट में लदा, पीस लोडिंग शुरू होने से पहले — जैसा है वैसा रखा, आगे नहीं बढ़ाया जाएगा
loaded here as sqft before piece loading started ¦ यहाँ पीस लोडिंग शुरू होने से पहले वर्ग फुट में लदा
loaded here — not in the platform plan any more ¦ यहाँ लदा — अब प्लेटफ़ॉर्म प्लान में नहीं
Same floor also takes ¦ इसी फ़्लोर में साथ में लगेंगे:
platform structure (blended Wood+Iron rate) ¦ प्लेटफ़ॉर्म ढांचा (लकड़ी+लोहा, मिला-जुला रेट)
What the stock plan pulls of this size for this floor ¦ इस फ़्लोर के लिए स्टॉक से इस साइज़ के कितने पीस निकलेंगे
Loading for: ¦ किसके लिए लोडिंग:
All venues ¦ सभी वेन्यू
No venue ¦ कोई वेन्यू नहीं
Show all venues ¦ सभी वेन्यू दिखाएँ
1 truck going to another function is not shown here. ¦ दूसरे फ़ंक्शन में जाने वाला 1 ट्रक यहाँ नहीं दिख रहा।
trucks going to other functions are not shown here. ¦ ट्रक दूसरे फ़ंक्शन में जा रहे हैं, वे यहाँ नहीं दिख रहे।
Send to all ¦ सभी के लिए भेजें
Pick where this trip goes ¦ यह ट्रिप कहाँ जाएगी, चुनें
Tap its function on "Goes to" (or All functions), then Dispatch. ¦ "Goes to" में उसका फ़ंक्शन (या All functions) चुनें, फिर डिस्पैच करें।
Kg per piece ¦ एक पीस में कितने किलो
How many kg one piece of this item holds. Once filled, Studio checks its free stock against the kg a function needs, and buys only the shortfall as real flowers. ¦ इस आइटम के एक पीस में कितने किलो हैं। भरने के बाद Studio इसका खाली स्टॉक फ़ंक्शन की ज़रूरत के किलो से मिलाएगा, और जितना कम पड़े सिर्फ़ उतना असली फूल खरीदेगा।
`;

export const UI_HI_MORE = Object.fromEntries(LIST.split("\n").map(l => l.split(" ¦ ")).filter(p => p.length === 2 && p[0].trim()).map(([en, hi]) => [en.trim(), hi.trim()]));
