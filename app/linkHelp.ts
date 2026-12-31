import type { Language } from "./languages";
const messages: Record<Language, [string,string,string]> = {
 English: ["This link has expired or was already used.", "This browser could not match the link to a sign-in request.", "Request a new link below and open only the newest email in this browser."],
 Hinglish: ["Link expire ho gaya ya pehle use ho chuka hai.", "Is browser mein link aur sign-in request match nahi hue.", "Neeche se naya link mangao aur isi browser mein sabse naya email kholo."],
 Hindi: ["लिंक की अवधि समाप्त हो गई है या इसका उपयोग हो चुका है।","इस ब्राउज़र में लिंक का मिलान नहीं हुआ।","नीचे नया लिंक माँगें और इसी ब्राउज़र में सबसे नया ईमेल खोलें।"],
 Bengali: ["লিঙ্কটির মেয়াদ শেষ হয়েছে বা এটি আগেই ব্যবহার করা হয়েছে।","এই ব্রাউজারে লিঙ্কটি মেলেনি।","নীচে নতুন লিঙ্ক চেয়ে এই ব্রাউজারেই সর্বশেষ ইমেল খুলুন।"],
 Gujarati: ["લિંકની મુદત પૂરી થઈ છે અથવા તેનો ઉપયોગ થઈ ગયો છે.","આ બ્રાઉઝરમાં લિંકનો મેળ મળ્યો નથી.","નીચે નવી લિંક માગો અને આ જ બ્રાઉઝરમાં સૌથી નવો ઇમેઇલ ખોલો."],
 Tamil: ["இணைப்பு காலாவதியாகிவிட்டது அல்லது ஏற்கெனவே பயன்படுத்தப்பட்டது.","இந்த உலாவியில் இணைப்பு பொருந்தவில்லை.","கீழே புதிய இணைப்பைக் கோரி இதே உலாவியில் சமீபத்திய மின்னஞ்சலைத் திறக்கவும்."],
 Telugu: ["లింక్ గడువు ముగిసింది లేదా ఇప్పటికే ఉపయోగించారు.","ఈ బ్రౌజర్‌లో లింక్ సరిపోలలేదు.","కింద కొత్త లింక్ కోరండి. ఇదే బ్రౌజర్‌లో తాజా ఇమెయిల్ తెరవండి."],
 Japanese: ["リンクは期限切れか、すでに使用されています。","このブラウザでログイン要求とリンクを照合できませんでした。","下から新しいリンクをリクエストし、このブラウザで最新のメールを開いてください。"]
};
export function linkHelp(lang:Language, reason:string) {
 const [expired,browser,retry]=messages[lang];
 return [reason==="browser"?browser:reason==="expired"?expired:"",retry].join(" ").trim();
}
