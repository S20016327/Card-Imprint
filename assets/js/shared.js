'use strict';
/* Imprint Creative — customer pages core (app / join / card). Arabic default, English via toggle. Numbers always Latin (0-9). */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
let LANG = 'ar'; try { LANG = localStorage.getItem('basma_lang') || 'ar'; } catch {}
const AR = s => String(s ?? ''); // kept for compatibility — digits stay Latin in both languages
const num = n => { const x = Number(n); return Number.isFinite(x) ? x.toLocaleString('en-US') : String(n ?? 0); };
function debounce(fn, ms = 300) { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; }

const DICT = {
 ar: {
  'brand':'بصمة إبداع','a.walletSub':'محفظة كروتك','a.signout':'خروج',
  'a.welcome':'أهلًا بك','a.loginSub':'ادخل بجوالك لتصل إلى كروت الولاء الخاصة بك','a.phone':'رقم الجوال','a.sendCode':'إرسال الرمز','a.loginSub2':'ادخل ببريدك أو جوالك لتصل إلى كروت الولاء الخاصة بك','a.emailTab':'البريد','a.phoneTab':'الجوال','a.email':'البريد الإلكتروني','a.emailCode':'إرسال كود للدخول','a.magicLink':'أو رابط سحري بضغطة واحدة ✨','a.changeId':'تغيير','a.otpNote2':'🔒 رمز لمرة واحدة أو رابط سحري صالح لدقائق. لا نطلب كلمة مرور.','a.magicSent':'أُرسل الرابط السحري لبريدك','a.devLink':'رابط التجربة:','a.openLink':'افتح الرابط للدخول ←','a.enterEmail':'أدخل بريدك الإلكتروني','a.pushOn':'تفعيل التنبيهات','a.pushOff':'إيقاف التنبيهات',
  'a.enterCode':'أدخل الرمز المرسل إلى','a.confirm':'تأكيد والدخول','a.resend':'إعادة إرسال الرمز','a.changePhone':'تغيير الرقم',
  'a.otpNote':'🔒 رمز لمرة واحدة صالح لمدة 10 دقائق. لا نطلب كلمة مرور.','a.devCode':'رمز التجربة:','a.sixDigits':'أدخل الأرقام الستة','a.newCodeSent':'أُرسل رمز جديد',
  'a.hi':'أهلًا','a.walletSub2':'كروتك وهداياك في مكان واحد','a.welcomeHiSub':'سجّل وادخل لتصلك كروتك وهداياك من متاجرك المفضلة','a.noCards':'لا توجد كروت بعد.<br>اطلب رابط كرت من متجرك المفضل.',
  'a.back':'→ رجوع للمحفظة','a.basmaCard':'كرت بصمة ·','a.activateHint':'فعّل كرتك لتبدأ بجمع الأختام.','a.activate':'تفعيل الكرت',
  'a.cardActive':'✅ كرتك نشط — أظهره عند الزيارة.','a.privacy':'تفضيلات الخصوصية',
  'a.locConsent':'📍 تنبيه الدائرة الذكية قرب الفرع (اختياري)','a.contactConsent':'🎉 عروض المناسبات (رسالة أسبوعية كحد أقصى)',
  'a.savePrefs':'حفظ التفضيلات','a.activity':'سجل النشاط','a.visitStamp':'ختم زيارة','a.redeem':'استبدال:','a.noActivity':'لا يوجد نشاط بعد.',
  'a.activated':'تم التفعيل ✅','a.prefsSaved':'حُفظت التفضيلات','a.welcomeToast':'أهلًا بك 👋',
  'a.streak':'سلسلة الزيارات','a.streakWeeks':'{n} أسابيع متتالية','a.longest':'أطول سلسلة','a.surprise':'مكافأة مفاجأة','a.circleNear':'أنت قريب من الفرع ☕','a.week':'أسبوع','a.keepStreak':'حافظ على سلسلتك — زرنا هذا الأسبوع أيضًا!',
  'a.foot':'بصمة إبداع · كل زيارة تترك بصمة ☕',
  'j.title':'سجّل واحصل على كرتك','j.intro':'سجّل بصمتك واحصل على كرت الولاء فورًا —','j.stamps':'{n} أختام ←','j.rewardFallback':'مكافأتك',
  'j.name':'اسمك *','j.namePh':'مثال: سارة','j.phone':'الجوال','j.email':'البريد',
  'j.loc':'📍 فعّل تنبيه «بصمتك ناقصة ختم» عندما أكون قريبًا من الفرع (اختياري — يعمل من شاشة القفل، وبموافقتك فقط)',
  'j.contact':'🎉 أوافق على استقبال عروض المناسبات (بحد أقصى رسالة أسبوعيًا، ولا شيء ليلًا)',
  'j.pdpl':'بياناتك محفوظة وفق نظام حماية البيانات الشخصية PDPL — يمكنك سحب الموافقة أو حذف بياناتك في أي وقت.',
  'j.birthday':'🎂 تاريخ الميلاد (اختياري — لهدية عيد ميلادك)','j.birthdayHint':'نستخدمه لنرسل لك هدية في يوم ميلادك فقط.',
  'a.birthday':'تاريخ الميلاد','a.birthdayHint':'اختياري — لنرسل لك هدية في عيد ميلادك','a.birthdaySaved':'حُفظ تاريخ الميلاد 🎂',
  'a.birthdayGift':'هدية عيد ميلادك 🎂','a.giftCode':'رمز الهدية','a.giftValidUntil':'صالح حتى','a.giftShow':'أظهر هذا الرمز عند الكاشير لاستبدال هديتك','a.giftStampsApplied':'أختام هدية الميلاد — تُضاف عند زيارتك','a.giftRedeemed':'تم استبدال الهدية ✅','a.giftExpired':'انتهت صلاحية الهدية',
  'j.submit':'إنشاء كرت البصمة 🎫','j.creating':'جارٍ إنشاء الكرت…','j.foot':'بصمة إبداع · كل زيارة تترك بصمة',
  'c.title':'كرت البصمة','c.ready':'كرتك جاهز! فعّله ليبدأ عدّ البصمات ☕','c.activate':'تفعيل الكرت ✅',
  'c.saved':'بصمتك عندنا محفوظة','c.savedSub':'أظهر هذا الكرت عند الطلب — كل زيارة تضيف ختمًا، وعند الاكتمال مكافأتك جاهزة.',
  'c.loc':'📍 تنبيه «بصمتك ناقصة ختم» قرب الفرع (اختياري)','c.contact':'🎉 عروض المناسبات (رسالة أسبوعية كحد أقصى)',
  'c.demoNote':'في النسخة التجريبية يُحفظ الكرت هنا؛ إصدار Apple/Google Wallet يأتي مع ربط المحفظة.',
  'c.activatedToast':'تم تفعيل الكرت 🎉','c.prefsSaved':'تم حفظ تفضيلاتك',
  'tier.silver':'فضية','tier.gold':'ذهبية','tier.platinum':'بلاتينية',
  'status.invited':'مدعو','status.active':'نشط','status.inactive':'غير نشط','status.blocked':'محظور','status.deleted':'مؤرشف',
  'source.manual':'يدوي','source.self_signup':'تسجيل ذاتي','source.qr':'QR','source.nfc':'NFC','source.pos':'كاشير','source.demo':'تجريبي','source.import':'استيراد',
  'toast.copied':'تم النسخ','planName.seed':'بذرة','planName.athar':'أثر','planName.ibdaa':'إبداع','planName.chains':'سلاسل',
  'mstatus.trial':'تجريبي','mstatus.active':'نشط','mstatus.suspended':'موقوف',
  'rel.now':'الآن','rel.m':'قبل {n} د','rel.h':'قبل {n} س','rel.d':'قبل {n} يوم',
  'cg.growth':'انمو وشارك','cg.gift':'أهدِ ختمًا','cg.giftSub':'أهدِ صديقًا ختمًا من رصيدك ليجرّب المتجر (يخصم ختمًا واحدًا).','cg.giftBtn':'🎁 أهدِ ختمًا لصديق','cg.giftName':'اسم الصديق (اختياري)','cg.giftNamePh':'مثال: سارة','cg.giftCreate':'إنشاء رابط الهدية','cg.giftCreated':'رابط هديتك جاهز — شاركه:','cg.giftShare':'مشاركة واتساب','cg.giftCopy':'نسخ الرابط','cg.giftMsg':'أهديتك ختمًا في {m}! افتح الرابط واستلمه ☕🎁','cg.giftLow':'رصيدك لا يكفي للإهداء (تحتاج ختمًا واحدًا)','cg.giftCap':'بلغت حد الإهداء الأسبوعي (3)','cg.giftBalance':'رصيدك بعد الإهداء: {n}','cg.referral':'ادعُ صديقًا','cg.referralSub':'شارك رابطك؛ تكسب ختمين ويكسب صديقك ختمًا عند أول زيارة.','cg.refYourLink':'رابط إحالتك','cg.refInvited':'مدعوون','cg.refJoined':'انضموا','cg.refRewarded':'كوفئت','cg.refMsg':'انضم إليّ في {m} واحصل على ختم ترحيبي ☕🤝','cg.challenges':'تحديات جماعية','cg.challengesSub':'انضم لتحدّي المجموعة واجمع أختامًا نحو الهدف.','cg.chJoin':'انضم','cg.chJoined':'منضم ✓','cg.chGoal':'الهدف','cg.chMembers':'أعضاء','cg.chEnds':'ينتهي','cg.chNone':'لا تحديات نشطة الآن.','cg.chProgress':'{p} / {g} ختم','cg.rewards':'سوق المكافآت','cg.rewardsSub':'استبدل أختامك بمكافآت متنوّعة.','cg.balance':'رصيدك: {n} ختم','cg.redeem':'استبدال','cg.redeemed':'تم الاستبدال 🎉','cg.redeemCode':'رمز التسليم','cg.redeemShow':'أظهر هذا الرمز عند الكاشير','cg.rewardsNone':'لا مكافآت متاحة الآن.','cg.cost':'{n} ختم','cg.notEnough':'رصيدك لا يكفي','cg.joinFirst':'فعّل كرتك أولًا',
  'gf.title':'هدية ختم 🎁','gf.intro':'{from} أهداك ختمًا في {m}! سجّل لتستلمه ويبدأ كرتك.','gf.accept':'استلام الهدية 🎁','gf.name':'اسمك *','gf.phone':'الجوال','gf.email':'البريد','gf.submit':'استلام وإنشاء كرتي','gf.done':'تم استلام الهدية! كرتك جاهز ☕','gf.expired':'انتهت صلاحية هذه الهدية.','gf.accepted':'هذه الهدية مقبولة مسبقًا.','gf.invalid':'الهدية غير موجودة.','gf.to':'إلى: {n}','gf.birthday':'🎂 تاريخ الميلاد (اختياري — لهدية عيد ميلادك)','gf.birthdayHint':'نستخدمه لنرسل لك هدية في يوم ميلادك فقط.',
  'rf.title':'دعوة صديق 🤝','rf.intro':'{from} دعاك للانضمام إلى {m} واحصل على ختم ترحيبي عند أول زيارة.','rf.join':'انضم واحصل على ختم 🤝','rf.name':'اسمك *','rf.phone':'الجوال','rf.email':'البريد','rf.submit':'انضمام وإنشاء كرتي','rf.done':'تم الانضمام! كرتك جاهز ☕','rf.used':'رابط الدعوة مستخدم مسبقًا.','rf.invalid':'رابط الدعوة غير صالح.','rf.birthday':'🎂 تاريخ الميلاد (اختياري — لهدية عيد ميلادك)','rf.birthdayHint':'نستخدمه لنرسل لك هدية في يوم ميلادك فقط.',
  'offers.sar':'ر.س','off.title':'عروض المتجر','off.recommended':'مقترح لك','off.becauseLike':'لأنك تحب {item}','off.pickedForYou':'اخترنا لك هذا العرض','off.flash':'عرض خاطف','off.endsIn':'ينتهي خلال','off.daysLeft':'{n} يوم متبقٍ','off.openEnd':'مستمر','off.none':'لا عروض نشطة الآن','off.personalized':'عروض مخصّصة حسب ذوقك','off.personalizedHint':'نقترح عروضًا تناسب صنفك المفضّل. يمكنك الإيقاف في أي وقت.','off.flashNear':'عرض خاطف بانتظارك قرب الفرع ⚡','off.min':'د','off.sec':'ث','off.expired':'انتهى','off.giftWelcome':'وختم ترحيبي إضافي 🎉','off.giftTwoSided':'صديقك يحصل على ختم ترحيبي، وأنت على ختم شكر عند قبوله 🤝'
 },
 en: {
  'brand':'Imprint Creative','a.walletSub':'Your card wallet','a.signout':'Sign out',
  'a.welcome':'Welcome','a.loginSub':'Sign in with your phone to reach your loyalty cards','a.phone':'Phone number','a.sendCode':'Send code','a.loginSub2':'Sign in with your email or phone to reach your loyalty cards','a.emailTab':'Email','a.phoneTab':'Phone','a.email':'Email','a.emailCode':'Send sign-in code','a.magicLink':'Or a one-click magic link ✨','a.changeId':'Change','a.otpNote2':'🔒 One-time code or magic link, valid for minutes. No password needed.','a.magicSent':'Magic link sent to your email','a.devLink':'Demo link:','a.openLink':'Open link to sign in →','a.enterEmail':'Enter your email','a.pushOn':'Enable notifications','a.pushOff':'Turn off notifications',
  'a.enterCode':'Enter the code sent to','a.confirm':'Verify & sign in','a.resend':'Resend code','a.changePhone':'Change number',
  'a.otpNote':'🔒 One-time code, valid for 10 minutes. No password needed.','a.devCode':'Demo code:','a.sixDigits':'Enter all 6 digits','a.newCodeSent':'New code sent',
  'a.hi':'Hi','a.walletSub2':'Your cards and gifts in one place','a.welcomeHiSub':'Sign in to get your cards and gifts from your favorite stores','a.noCards':'No cards yet.<br>Ask your favorite store for a card link.',
  'a.back':'← Back to wallet','a.basmaCard':'Imprint card ·','a.activateHint':'Activate your card to start collecting stamps.','a.activate':'Activate card',
  'a.cardActive':'✅ Your card is active — show it on your next visit.','a.privacy':'Privacy preferences',
  'a.locConsent':'📍 Smart-circle nudge near the branch (optional)','a.contactConsent':'🎉 Occasion offers (max one message per week)',
  'a.savePrefs':'Save preferences','a.activity':'Activity','a.visitStamp':'Visit stamp','a.redeem':'Redeemed:','a.noActivity':'No activity yet.',
  'a.activated':'Activated ✅','a.prefsSaved':'Preferences saved','a.welcomeToast':'Welcome 👋',
  'a.streak':'Visit streak','a.streakWeeks':'{n} consecutive weeks','a.longest':'Longest streak','a.surprise':'Surprise reward','a.circleNear':'You’re near the branch ☕','a.week':'week','a.keepStreak':'Keep your streak — visit us this week too!',
  'a.foot':'Imprint Creative · Every visit leaves a mark ☕',
  'j.title':'Sign up & get your card','j.intro':'Register your mark and get your loyalty card instantly —','j.stamps':'{n} stamps →','j.rewardFallback':'your reward',
  'j.name':'Your name *','j.namePh':'e.g. Sara','j.phone':'Phone','j.email':'Email',
  'j.loc':'📍 Enable the “your mark is one stamp away” nudge when I am near the branch (optional — works from the lock screen, only with your consent)',
  'j.contact':'🎉 I agree to receive occasion offers (at most one message per week, nothing at night)',
  'j.pdpl':'Your data is protected under the Personal Data Protection Law (PDPL) — you can withdraw consent or delete your data at any time.',
  'j.birthday':'🎂 Birthday (optional — for your birthday gift)','j.birthdayHint':'We use it only to send you a gift on your birthday.',
  'a.birthday':'Birthday','a.birthdayHint':'Optional — so we can send you a birthday gift','a.birthdaySaved':'Birthday saved 🎂',
  'a.birthdayGift':'Your birthday gift 🎂','a.giftCode':'Gift code','a.giftValidUntil':'Valid until','a.giftShow':'Show this code at the counter to redeem your gift','a.giftStampsApplied':'Birthday gift stamps — added on your visit','a.giftRedeemed':'Gift redeemed ✅','a.giftExpired':'Gift expired',
  'j.submit':'Create my Imprint card 🎫','j.creating':'Creating your card…','j.foot':'Imprint Creative · Every visit leaves a mark',
  'c.title':'Imprint card','c.ready':'Your card is ready! Activate it to start counting stamps ☕','c.activate':'Activate card ✅',
  'c.saved':'Your mark is saved with us','c.savedSub':'Show this card when you order — every visit adds a stamp, and when complete your reward is ready.',
  'c.loc':'📍 “One stamp away” nudge near the branch (optional)','c.contact':'🎉 Occasion offers (max one message per week)',
  'c.demoNote':'In this demo the card is saved here; Apple/Google Wallet passes arrive with the wallet integration.',
  'c.activatedToast':'Card activated 🎉','c.prefsSaved':'Preferences saved',
  'tier.silver':'Silver','tier.gold':'Gold','tier.platinum':'Platinum',
  'status.invited':'Invited','status.active':'Active','status.inactive':'Inactive','status.blocked':'Blocked','status.deleted':'Archived',
  'source.manual':'Manual','source.self_signup':'Self sign-up','source.qr':'QR','source.nfc':'NFC','source.pos':'POS','source.demo':'Demo','source.import':'Import',
  'toast.copied':'Copied','planName.seed':'Seed','planName.athar':'Athar','planName.ibdaa':'Ibdaa','planName.chains':'Chains',
  'mstatus.trial':'Trial','mstatus.active':'Active','mstatus.suspended':'Suspended',
  'rel.now':'just now','rel.m':'{n}m ago','rel.h':'{n}h ago','rel.d':'{n}d ago',
  'cg.growth':'Grow & share','cg.gift':'Gift a stamp','cg.giftSub':'Gift a friend one stamp from your balance so they try the store (deducts one stamp).','cg.giftBtn':'🎁 Gift a stamp to a friend','cg.giftName':'Friend name (optional)','cg.giftNamePh':'e.g. Sara','cg.giftCreate':'Create gift link','cg.giftCreated':'Your gift link is ready — share it:','cg.giftShare':'Share on WhatsApp','cg.giftCopy':'Copy link','cg.giftMsg':'I gifted you a stamp at {m}! Open the link to claim it ☕🎁','cg.giftLow':'Not enough balance to gift (need one stamp)','cg.giftCap':'Weekly gift limit reached (3)','cg.giftBalance':'Balance after gift: {n}','cg.referral':'Invite a friend','cg.referralSub':'Share your link; you earn 2 stamps and your friend earns 1 on their first visit.','cg.refYourLink':'Your referral link','cg.refInvited':'Invited','cg.refJoined':'Joined','cg.refRewarded':'Rewarded','cg.refMsg':'Join me at {m} and get a welcome stamp ☕🤝','cg.challenges':'Group challenges','cg.challengesSub':'Join a group challenge and collect stamps toward the goal.','cg.chJoin':'Join','cg.chJoined':'Joined ✓','cg.chGoal':'Goal','cg.chMembers':'members','cg.chEnds':'Ends','cg.chNone':'No active challenges right now.','cg.chProgress':'{p} / {g} stamps','cg.rewards':'Rewards market','cg.rewardsSub':'Redeem your stamps for a variety of rewards.','cg.balance':'Your balance: {n} stamps','cg.redeem':'Redeem','cg.redeemed':'Redeemed 🎉','cg.redeemCode':'Fulfillment code','cg.redeemShow':'Show this code at the counter','cg.rewardsNone':'No rewards available right now.','cg.cost':'{n} stamps','cg.notEnough':'Not enough balance','cg.joinFirst':'Activate your card first',
  'gf.title':'A stamp gift 🎁','gf.intro':'{from} gifted you a stamp at {m}! Sign up to claim it and start your card.','gf.accept':'Claim the gift 🎁','gf.name':'Your name *','gf.phone':'Phone','gf.email':'Email','gf.submit':'Claim & create my card','gf.done':'Gift claimed! Your card is ready ☕','gf.expired':'This gift has expired.','gf.accepted':'This gift was already claimed.','gf.invalid':'Gift not found.','gf.to':'To: {n}','gf.birthday':'🎂 Date of birth (optional — for your birthday gift)','gf.birthdayHint':'We only use it to send you a gift on your birthday.',
  'rf.title':'Friend invite 🤝','rf.intro':'{from} invited you to join {m} and get a welcome stamp on your first visit.','rf.join':'Join & get a stamp 🤝','rf.name':'Your name *','rf.phone':'Phone','rf.email':'Email','rf.submit':'Join & create my card','rf.done':'Joined! Your card is ready ☕','rf.used':'This invite link was already used.','rf.invalid':'Invalid invite link.','rf.birthday':'🎂 Date of birth (optional — for your birthday gift)','rf.birthdayHint':'We only use it to send you a gift on your birthday.',
  'offers.sar':'SAR','off.title':'Store offers','off.recommended':'Picked for you','off.becauseLike':'Because you like {item}','off.pickedForYou':'We picked this offer for you','off.flash':'Flash offer','off.endsIn':'Ends in','off.daysLeft':'{n} days left','off.openEnd':'Ongoing','off.none':'No active offers right now','off.personalized':'Offers personalized to your taste','off.personalizedHint':'We suggest offers matching your favorite item. You can opt out anytime.','off.flashNear':'A flash offer awaits you near the branch ⚡','off.min':'m','off.sec':'s','off.expired':'Expired','off.giftWelcome':'plus a bonus welcome stamp 🎉','off.giftTwoSided':'Your friend gets a welcome stamp, and you get a thank-you stamp when they accept 🤝'
 }
};
function t(k, vars) { let s = (DICT[LANG] && DICT[LANG][k] != null) ? DICT[LANG][k] : (DICT.en[k] != null ? DICT.en[k] : k); if (vars) for (const key in vars) s = s.split('{' + key + '}').join(vars[key]); return s; }
function applyLang() {
  document.documentElement.lang = LANG; document.documentElement.dir = LANG === 'ar' ? 'rtl' : 'ltr';
  window.__LANG = LANG; // demo mock follows the toggle
  $$('[data-i18n]').forEach(el => { el.textContent = t(el.dataset.i18n); });
  $$('[data-i18n-ph]').forEach(el => { el.placeholder = t(el.dataset.i18nPh); });
  $$('.lang-toggle').forEach(el => { el.textContent = LANG === 'ar' ? 'EN' : 'ع'; });
}
function setLang(l) { LANG = l; try { localStorage.setItem('basma_lang', l); } catch {} applyLang(); if (typeof onLangChange === 'function') onLangChange(); if (window.BasmaSkin) BasmaSkin.apply(BasmaSkin.current()); }
function bindLang() { $$('.lang-toggle').forEach(el => el.addEventListener('click', () => setLang(LANG === 'ar' ? 'en' : 'ar'))); }

const ERR_EN = { 'محاولات كثيرة، انتظر قليلًا':'Too many attempts — please wait','أدخل الرمز المكوّن من 6 أرقام':'Enter the 6-digit code','اطلب رمزًا أولًا':'Request a code first','انتهت صلاحية الرمز، اطلب رمزًا جديدًا':'Code expired — request a new one','محاولات كثيرة، اطلب رمزًا جديدًا':'Too many attempts — request a new code','الرمز غير صحيح':'Incorrect code','الكرت غير موجود':'Card not found','رابط التسجيل غير متاح':'Sign-up link unavailable','المتجر غير متاح حاليًا':'Store currently unavailable','الاسم مطلوب':'Name is required','أدخل جوالًا أو بريدًا لاستلام الكرت':'Add a phone or email to receive your card','أدخل جوالًا أو بريدًا':'Add a phone or email','رقم الجوال غير صالح':'Invalid phone number','البريد غير صالح':'Invalid email','الرابط غير موجود':'Link not found','تم إلغاء هذا الرابط':'This link has been revoked','انتهت صلاحية الرابط':'This link has expired','العميل موجود بهذا الجوال':'A customer with this phone already exists','العميل موجود بهذا البريد':'A customer with this email already exists','unauthorized':'Session expired — please sign in again','not_found':'Not found' };
const locErr = m => LANG === 'en' ? (ERR_EN[m] || m) : m;
async function api(path, opts = {}) {
  opts = { ...opts };
  const headers = { 'X-Basma-Client': 'portal', 'X-Basma-Lang': LANG, ...(opts.headers || {}) };
  if (opts.body !== undefined && typeof opts.body !== 'string') { headers['Content-Type'] = 'application/json'; opts.body = JSON.stringify(opts.body); }
  const timeoutMs = opts.timeoutMs; delete opts.timeoutMs;
  let timer;
  if (timeoutMs && typeof AbortController !== 'undefined') { const ctrl = new AbortController(); opts.signal = ctrl.signal; timer = setTimeout(() => ctrl.abort(), timeoutMs); }
  try {
    const r = await fetch(path, { ...opts, headers, credentials: 'same-origin' });
    const ct = r.headers.get('content-type') || '';
    const data = ct.includes('json') ? await r.json() : await r.text();
    if (!r.ok) { const e = new Error(locErr((data && data.error) || r.statusText)); e.status = r.status; e.data = data; throw e; }
    return data;
  } catch (e) {
    if (e && e.name === 'AbortError') { const te = new Error(LANG === 'ar' ? 'انتهت مهلة الاتصال — حاول مجددًا' : 'Connection timed out — please retry'); te.status = 408; throw te; }
    throw e;
  } finally { if (timer) clearTimeout(timer); }
}
let toastTimer;
function toast(msg, kind = '') { const el = $('#toast'); if (!el) return; el.textContent = msg; el.className = 'show ' + kind; clearTimeout(toastTimer); toastTimer = setTimeout(() => el.className = '', 2800); }
const dateLoc = () => LANG === 'ar' ? 'ar-u-nu-latn' : 'en-US';
function fmtDate(v) { if (!v) return '—'; return new Date(v).toLocaleDateString(dateLoc(), { year: 'numeric', month: 'short', day: 'numeric' }); }
function fmtDateTime(v) { if (!v) return '—'; return new Date(v).toLocaleString(dateLoc(), { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }); }
function rel(v) { if (!v) return '—'; const m = Math.floor((Date.now() - new Date(v)) / 60000); if (m < 1) return t('rel.now'); if (m < 60) return t('rel.m', { n: m }); const h = Math.floor(m / 60); if (h < 24) return t('rel.h', { n: h }); return t('rel.d', { n: Math.floor(h / 24) }); }
const STATUS_KIND = { invited: 'warn', active: 'ok', inactive: 'neutral', blocked: 'bad', deleted: 'neutral' };
const TIER_KEY = { 'فضية': 'silver', 'ذهبية': 'gold', 'بلاتينية': 'platinum', Silver: 'silver', Gold: 'gold', Platinum: 'platinum' };
const TIER_KIND = { silver: 'neutral', gold: 'gold', platinum: 'dark' };
function badge(text, kind) { return `<span class="badge ${kind}"><span class="dot"></span>${esc(text)}</span>`; }
function statusBadge(s) { return badge(t('status.' + s), STATUS_KIND[s] || 'neutral'); }
function tierBadge(tier) { const k = TIER_KEY[tier] || 'silver'; return badge(t('tier.' + k), TIER_KIND[k]); }
function sourceLabel(s) { return t('source.' + s); }
const LINK_STATE = l => !l.link_id ? ['none', 'neutral'] : l.link_status === 'revoked' ? ['revoked', 'bad'] : l.link_status === 'expired' ? ['expired', 'warn'] : l.link_activated_at ? ['activated', 'ok'] : l.link_opened_at ? ['opened', 'info'] : l.link_sent_at ? ['sent', 'warn'] : ['ready', 'neutral'];
function linkBadge(row) { const x = LINK_STATE(row); return badge(x[0], x[1]); }
function progress(row) { const req = row.stamps_required || 8; const c = Math.min(row.stamps_count || 0, req); const pct = Math.round(c / req * 100); return `<div class="progress"><div class="bar"><i style="width:${pct}%"></i></div><span class="n mono">${c}/${req}</span></div>`; }
function initials(name) { return String(name || '?').trim().slice(0, 1).toUpperCase(); }
async function copyText(text) { try { await navigator.clipboard.writeText(text); toast(t('toast.copied'), 'ok'); return true; } catch { const ta = document.createElement('textarea'); ta.value = text; document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove(); toast(t('toast.copied'), 'ok'); return true; } }
function waLink(phone, text) { const p = String(phone || '').replace(/[^\d]/g, ''); return `https://wa.me/${p}?text=${encodeURIComponent(text)}`; }
function mailLink(email, subject, text) { return `mailto:${encodeURIComponent(email)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(text)}`; }
function openOverlay(id) { $('#' + id)?.classList.add('show'); }
function closeOverlay(id) { $('#' + id)?.classList.remove('show'); }
function drawer(id, show) { $('#' + id)?.classList.toggle('show', show); $('#overlay')?.classList.toggle('show', show); }
function modal(id, show) { $('#' + id)?.classList.toggle('show', show); }
function downloadCsv(path) { window.location.href = path; }
function planName(p) { return t('planName.' + p); }
function merchantStatus(s) { return [t('mstatus.' + s), { trial: 'warn', active: 'ok', suspended: 'bad' }[s] || 'neutral']; }
function roleHome(r) { return r === 'provider' ? '/provider.html' : r === 'staff' ? '/staff.html' : r === 'merchant' ? '/merchant.html' : '/login.html'; }
function requireAuth(role) { const loginUrl = role === 'provider' ? '/provider-login.html' : role === 'staff' ? '/staff-login.html' : '/login.html'; return api('/api/auth/me').then(me => { if (role && me.role !== role) { location.href = roleHome(me.role); throw new Error('role_mismatch'); } return me; }).catch(e => { if (e.status === 401) { location.href = loginUrl + '?next=' + encodeURIComponent(location.pathname); throw e; } throw e; }); }
function bindLogout() { $('#logoutBtn')?.addEventListener('click', async () => { await api('/api/auth/logout', { method: 'POST', body: {} }); location.href = location.pathname.includes('provider') ? '/provider-login.html' : location.pathname.includes('staff') ? '/staff-login.html' : '/login.html'; }); }
function bindMenu() { $('#menuBtn')?.addEventListener('click', () => $('#sidebar')?.classList.toggle('show')); $('#overlay')?.addEventListener('click', () => { $('#sidebar')?.classList.remove('show'); $$('.drawer').forEach(d => d.classList.remove('show')); $('#overlay').classList.remove('show'); }); }
function shareMessage(merchant, name, url, category) { const ic = (window.BasmaCategories && window.BasmaCategories.icon(category)) || '☕'; return LANG === 'ar' ? `أهلًا ${name} 👋\nهذا كرت الولاء الخاص بك في ${merchant} من بصمة إبداع.\nافتح الرابط واحفظ كرتك: ${url}\nكل زيارة تترك بصمة ${ic}` : `Hi ${name} 👋\nHere is your loyalty card at ${merchant}, powered by Imprint Creative.\nOpen and save your card: ${url}\nEvery visit leaves a mark ${ic}`; }

/* ---- Health monitor (wave 2): poll /api/health every 60s; show an Arabic maintenance overlay if the DB/API is down. ---- */
(function healthMonitor() {
  let overlay = null;
  const TXT = {
    ar: { title: 'الخدمة تحت الصيانة المؤقتة', body: 'نعمل على إعادة الاتصال بقاعدة البيانات، ونعود قريبًا بإذن الله.', note: 'بياناتك محفوظة بأمان — أعد المحاولة بعد قليل.', retry: 'إعادة المحاولة', dir: 'rtl' },
    en: { title: 'Service under temporary maintenance', body: 'We are reconnecting to the database and will be back shortly.', note: 'Your data is safe — please try again in a moment.', retry: 'Retry', dir: 'ltr' }
  };
  function build() {
    const L = TXT[LANG === 'en' ? 'en' : 'ar'];
    const d = document.createElement('div');
    d.id = 'basmaMaintenance'; d.setAttribute('dir', L.dir);
    d.style.cssText = 'position:fixed;inset:0;z-index:99999;background:#0f3d30;color:#F7ECD6;display:none;flex-direction:column;align-items:center;justify-content:center;text-align:center;padding:24px;';
    d.innerHTML = '<div style="font-size:46px;margin-bottom:14px;">🛠️</div>'
      + '<h1 style="margin:0 0 12px;font-size:26px;color:#F7ECD6;">' + L.title + '</h1>'
      + '<p style="margin:0 0 8px;font-size:16px;opacity:.92;max-width:420px;">' + L.body + '</p>'
      + '<p style="margin:0;font-size:14px;opacity:.7;">' + L.note + '</p>'
      + '<button id="basmaMaintRetry" style="margin-top:22px;padding:10px 24px;border-radius:10px;border:1px solid #DAAD53;background:transparent;color:#DAAD53;font-size:15px;cursor:pointer;">' + L.retry + '</button>';
    document.body.appendChild(d);
    d.querySelector('#basmaMaintRetry').addEventListener('click', check);
    return d;
  }
  async function check() {
    let ok = false;
    try { const r = await fetch('/api/health', { headers: { 'X-Basma-Client': 'portal' } }); if (r.ok) { const j = await r.json(); ok = j.ok !== false && j.db !== 'down'; } } catch { ok = false; }
    if (!ok) { if (!overlay) overlay = build(); overlay.style.display = 'flex'; }
    else if (overlay) { overlay.style.display = 'none'; }
  }
  function start() { check(); setInterval(check, 60000); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
