/* Shared Arabic/English UI. Only presentation changes; submitted values stay intact. */
(function () {
  'use strict';
  const base = new URL('.', document.currentScript.src);
  const STORAGE_KEY = 'bein-cash-language';
  const words = {
    'Connect with us': 'تواصل معنا',
    'Social links will appear here when added by the team.': 'ستظهر روابط التواصل هنا بعد إضافتها من الإدارة.',
    'Could not load social links.': 'تعذر تحميل روابط التواصل.',
    'Social media links': 'روابط التواصل الاجتماعي',
    'These icons appear in the second dashboard panel. Only enabled links are shown.': 'تظهر الأيقونات في البطاقة الثانية بلوحة الحساب. تظهر الروابط المفعّلة فقط.',
    'Save social links': 'حفظ روابط التواصل',
    'Social links saved': 'تم حفظ روابط التواصل',
    'Search payout accounts': 'البحث بحساب استلام الأموال',
    'Search payout account': 'البحث بحساب السحب',
    'Search payout email, wallet, or bank account': 'البريد أو المحفظة أو الحساب البنكي للسحب',
    'All methods': 'جميع وسائل الدفع',
    'Requests are grouped by the exact payout account and payment method, including different members using the same destination.': 'تُجمع الطلبات حسب حساب الاستلام المطابق ووسيلة الدفع، بما فيها طلبات الأعضاء المختلفين لنفس الحساب.',
    'REQUESTS': 'الطلبات',
    'UNPAID': 'غير المدفوعة',
    'Review account': 'مراجعة الحساب',
    'No matching payout accounts.': 'لا توجد حسابات سحب مطابقة.',
    'Payout account review': 'مراجعة حساب السحب',
    'Unpaid requests': 'طلبات غير مدفوعة',
    'Total to transfer': 'إجمالي مبلغ التحويل',
    'Send one transfer using your payment provider, then confirm it here. This action records payment; it does not send money automatically.': 'أرسل تحويلًا واحدًا من مزود الدفع ثم أكّده هنا. يسجل هذا الإجراء الدفع ولا يرسل الأموال تلقائيًا.',
    'Transfer reference': 'مرجع عملية التحويل',
    'I have sent the combined transfer to this exact account.': 'أؤكد إرسال التحويل المجمع إلى هذا الحساب تحديدًا.',
    'Approve and mark this batch paid': 'اعتماد الطلبات وتسجيل دفعها مجمّعة',
    'Combined payment recorded': 'تم تسجيل الدفع المجمع',
    'No unpaid requests for this account.': 'لا توجد طلبات غير مدفوعة لهذا الحساب.',
    'All account withdrawals': 'جميع سحوبات الحساب',
    'Maximum 1000 requests per batch. Remaining requests can be processed in another batch.': 'الحد الأقصى 1000 طلب في الدفعة الواحدة. يمكن تسوية الباقي بدفعة أخرى.',
    'Member details': 'تفاصيل العضو',
    'Registration IP': 'عنوان IP عند التسجيل',
    'Not recorded for older accounts': 'غير مسجل للحسابات القديمة',
    'IP history and risk': 'سجل عناوين IP ودرجات المخاطر',
    'High IP risk': 'مخاطر مرتفعة لعنوان IP',
    'VPN, proxy, or Tor detected': 'تم اكتشاف VPN أو بروكسي أو Tor',
    'RISK': 'المخاطر',
    'LAST SEEN': 'آخر ظهور',
    'CHECKED': 'تاريخ الفحص',
    'Not checked': 'لم يُفحص',
    'Member offers': 'عروض العضو',
    'No IP history recorded yet.': 'لا يوجد سجل لعناوين IP بعد.',
    'No offers recorded for this member.': 'لا توجد عروض مسجلة لهذا العضو.',
    'Only submitted or provider-reported offers can be shown. Providers do not report every offer a member opens.': 'تظهر العروض المقدمة أو التي أرسل الشريك بياناتها فقط؛ لا يرسل الشركاء كل عرض يفتحه العضو.',
    'VPN and IP risk protection': 'الحماية من VPN ومخاطر IP',
    'Enable IPQualityScore checks': 'تفعيل فحص IPQualityScore',
    'Block VPN, proxy, and Tor': 'حظر VPN والبروكسي وTor',
    'Suspend when risk score is greater than': 'إيقاف الحساب عندما تتجاوز درجة المخاطر',
    'Scores run from 0 to 100. Higher means riskier. Failed checks pause access without suspending the account. Administrators are exempt to preserve recovery access.': 'الدرجة من 0 إلى 100؛ الأعلى أكثر خطورة. تعذّر الفحص يوقف الوصول مؤقتًا دون تعليق الحساب. حسابات الإدارة مستثناة للحفاظ على إمكانية الاستعادة.',
    'Save IP security settings': 'حفظ إعدادات حماية IP',
    'IP security settings saved': 'تم حفظ إعدادات حماية IP',
    'Protection active': 'الحماية مفعّلة',
    'Protection inactive': 'الحماية غير مفعّلة',
    'The API key is configured securely on the server.': 'مفتاح الخدمة محفوظ بأمان على الخادم.',
    'Add IPQS_API_KEY in Railway to activate real checks. The key must not be placed in website files.': 'أضف المتغير السري IPQS_API_KEY في Railway لتفعيل الفحص الحقيقي. لا تضع المفتاح في ملفات الموقع.',
    'Add IPQS_API_KEY in Railway before enabling IP checks': 'أضف IPQS_API_KEY في Railway قبل تفعيل فحص IP',
    'This account is suspended because the IP risk is high. Contact support.': 'تم إيقاف الحساب لأن مخاطر عنوان IP مرتفعة. تواصل مع الدعم.',
    'VPN, proxy, or Tor detected. This account is suspended. Contact support.': 'تم اكتشاف VPN أو بروكسي أو Tor وإيقاف الحساب. تواصل مع الدعم.',
    'IP security verification is unavailable. Please try again later.': 'تعذر التحقق من أمان عنوان IP حاليًا. حاول مرة أخرى لاحقًا.',
    'Account security check': 'التحقق من أمان الحساب',
    'Try again': 'إعادة المحاولة',
    'Your IP address is recorded for security and may be checked with IPQualityScore to detect VPN and fraud risk.': 'يُسجَّل عنوان IP للحماية، وقد يُفحص بواسطة IPQualityScore لاكتشاف VPN ومخاطر الاحتيال.',
    'Enter the transfer reference': 'أدخل مرجع عملية التحويل',
    'Payout requests changed. Refresh and review the account again.': 'تغيرت طلبات السحب. حدّث الصفحة وراجع الحساب مجددًا.',
    'A reserved balance needs review. No payouts were changed.': 'يوجد رصيد محجوز يحتاج للمراجعة. لم يتم تعديل أي طلب سحب.',
    'Use an HTTPS link for the selected social network': 'استخدم رابط HTTPS تابعًا لمنصة التواصل المحددة',
    'Completed offers': 'العروض المكتملة',
    'Completed offers | bein cash': 'العروض المكتملة | bein cash',
    'Your completed offers': 'عروضك المكتملة',
    'Your latest verified completions': 'أحدث العروض المكتملة المؤكدة',
    'View all completed offers': 'عرض جميع العروض المكتملة',
    'All verified offers credited to your account.': 'جميع العروض المؤكدة التي أُضيفت أرباحها إلى حسابك.',
    'Total offer earnings': 'إجمالي أرباح العروض',
    'No completed offers yet. Complete an offer to see it here.': 'لا توجد عروض مكتملة بعد. أكمل عرضًا ليظهر هنا.',
    'Loading completed offers…': 'جارٍ تحميل العروض المكتملة…',
    'Could not load completed offers': 'تعذر تحميل العروض المكتملة',
    'Load more': 'عرض المزيد',
    'Payout settings': 'إعدادات السحب',
    'Site minimum withdrawal (USD)': 'الحد الأدنى للسحب في الموقع (بالدولار)',
    'Apply this minimum to all withdrawal methods': 'تطبيق هذا الحد الأدنى على جميع وسائل السحب',
    'The site minimum is enforced for every payout. Individual methods can have a higher minimum.': 'يُطبَّق الحد الأدنى للموقع على كل طلب سحب. ويمكن تحديد حد أعلى لكل وسيلة.',
    'Save payout settings': 'حفظ إعدادات السحب',
    'Payout settings saved': 'تم حفظ إعدادات السحب',
    'Could not save payout settings': 'تعذر حفظ إعدادات السحب',
    'Dashboard': 'لوحة الحساب',
    'Overview': 'نظرة عامة',
    'Offer walls': 'مواقع العروض',
    'Withdraw': 'سحب الأرباح',
    'Withdrawals': 'السحوبات',
    'Cash out': 'سحب الأرباح',
    'Rewards': 'المكافآت',
    'Referrals': 'الإحالات',
    'Transactions': 'المعاملات',
    'Leaderboard': 'قائمة المتصدرين',
    'Support': 'الدعم',
    'Profile': 'الملف الشخصي',
    'Settings': 'الإعدادات',
    'Log in': 'تسجيل الدخول',
    'Log out': 'تسجيل الخروج',
    'Register': 'إنشاء حساب',
    'Create account': 'إنشاء حساب',
    'Create an account': 'إنشاء حساب',
    'Create your account': 'أنشئ حسابك',
    'Admin': 'الإدارة',
    'Admin login': 'دخول الإدارة',
    'Administrator email': 'البريد الإلكتروني للمسؤول',
    'Sign in to admin': 'دخول لوحة الإدارة',
    'Member login': 'دخول الأعضاء',
    'Member view': 'واجهة الأعضاء',
    'Admin panel': 'لوحة التحكم',
    'Sign in to manage members, payouts, and offer wall partners.': 'سجّل الدخول لإدارة الأعضاء والسحوبات وشركاء العروض.',
    'Review payouts, configure withdrawal methods, and manage your offer wall partners.': 'راجع السحوبات وأضف طرق السحب وأدر شركاء العروض.',
    '↻ Refresh': '↻ تحديث',
    'Refresh': 'تحديث',
    'Welcome back': 'أهلًا بعودتك',
    'Welcome back,': 'أهلًا بعودتك،',
    'Log in to manage your earnings, offers, and payouts.': 'سجّل الدخول لإدارة أرباحك وعروضك وسحوباتك.',
    'Email address': 'البريد الإلكتروني',
    'Email': 'البريد الإلكتروني',
    'Password': 'كلمة المرور',
    'Your password': 'كلمة المرور',
    'Forgot password?': 'نسيت كلمة المرور؟',
    'New to bein cash?': 'جديد في bein cash؟',
    'Join bein cash and start earning from simple online activities.': 'انضم إلى bein cash وابدأ الربح من أنشطة بسيطة على الإنترنت.',
    'Full name': 'الاسم الكامل',
    'Referral code': 'كود الإحالة',
    '(optional)': '(اختياري)',
    'Optional': 'اختياري',
    'I agree to the terms and privacy policy, and confirm I am at least 13 years old.': 'أوافق على الشروط وسياسة الخصوصية وأؤكد أن عمري 13 عامًا على الأقل.',
    'Already have an account?': 'لديك حساب بالفعل؟',
    'At least 8 characters': '8 أحرف على الأقل',
    'Earn more from every opportunity': 'اربح أكثر من كل فرصة',
    'Earn more from every opportunity.': 'اربح أكثر من كل فرصة.',
    'Open dashboard': 'فتح لوحة الحساب',
    'Earn from offer walls': 'اربح من مواقع العروض',
    'Open trusted partner walls and complete tasks to earn rewards.': 'افتح مواقع شركائنا الموثوقين وأكمل المهام للحصول على المكافآت.',
    'Cash out your way': 'اسحب أرباحك بالطريقة التي تناسبك',
    'PayPal, Bitcoin, bank transfer, or gift cards from $5.00.': 'باي بال أو بيتكوين أو تحويل بنكي أو بطاقات هدايا، بدءًا من ‎$5.00.',
    'Invite & earn 5%': 'ادعُ أصدقاءك واربح 5%',
    'Lifetime commission on every reward your friends complete.': 'عمولة مدى الحياة على مكافآت أصدقائك.',
    'Explore partner walls with fresh tasks every day.': 'اكتشف مواقع الشركاء ومهامًا جديدة كل يوم.',
    'Rewards & streak': 'المكافآت والاستمرارية',
    'Track milestones and build a daily earning streak.': 'تابع إنجازاتك وحافظ على الربح يوميًا.',
    'See the top earners in the bein cash community.': 'تعرّف على أكثر الأعضاء ربحًا في مجتمع bein cash.',
    'A professional rewards dashboard built for bein cash.': 'لوحة مكافآت احترافية من bein cash.',
    'Preview mode': 'وضع المعاينة',
    'Preview mode — run the Node server in': 'وضع المعاينة — شغّل خادم Node في',
    'to enable accounts, balances, and real payouts.': 'لتفعيل الحسابات والأرصدة والسحوبات الفعلية.',
    'Static preview. Run the Node server for accounts, balances and real payouts.': 'معاينة ثابتة. شغّل خادم Node لتفعيل الحسابات والأرصدة والسحوبات.',
    'Member since': 'عضو منذ',
    'Daily Streak': 'الاستمرارية اليومية',
    'Your referral link': 'رابط الإحالة الخاص بك',
    'Invite friends and earn commission': 'ادعُ أصدقاءك واربح عمولة',
    'Copy link': 'نسخ الرابط',
    'Copy': 'نسخ',
    'Commission:': 'العمولة:',
    'for life time': 'مدى الحياة',
    'ⓘ Track referrals in Referrals': 'ⓘ تابع إحالاتك من صفحة الإحالات',
    'Lifetime Earnings': 'إجمالي الأرباح',
    'Current Balance': 'الرصيد الحالي',
    'Holding Balance': 'الرصيد المحجوز',
    'Referral Earnings': 'أرباح الإحالات',
    'Earnings Overview': 'نظرة عامة على الأرباح',
    'Weekly': 'أسبوعي',
    'Sun': 'الأحد', 'Mon': 'الاثنين', 'Tue': 'الثلاثاء', 'Wed': 'الأربعاء', 'Thu': 'الخميس', 'Fri': 'الجمعة', 'Sat': 'السبت',
    'Featured Offer Walls': 'مواقع عروض مميزة',
    'View all': 'عرض الكل',
    'View all →': 'عرض الكل ←',
    'Recent Rewards': 'أحدث المكافآت',
    'Open offer walls': 'فتح مواقع العروض',
    'Open offer walls →': 'فتح مواقع العروض ←',
    'Quick access': 'وصول سريع',
    'Settings →': 'الإعدادات ←',
    'No offer walls are available right now.': 'لا توجد مواقع عروض متاحة حاليًا.',
    'No rewards yet. Open an offer wall to start earning.': 'لا توجد مكافآت بعد. افتح أحد مواقع العروض لبدء الربح.',
    'Partner wall': 'موقع شريك',
    'Open to earn': 'افتح لبدء الربح',
    'Open': 'فتح',
    'Explore trusted offer partners and find more ways to earn.': 'اكتشف شركاء العروض الموثوقين وطرقًا جديدة للربح.',
    'Loading…': 'جارٍ التحميل…',
    'Loading offer walls…': 'جارٍ تحميل مواقع العروض…',
    'Connecting to your bein cash account.': 'جارٍ الاتصال بحسابك على bein cash.',
    'How offer walls work': 'كيف تعمل مواقع العروض؟',
    'Simple and clear': 'خطوات بسيطة وواضحة',
    'Choose a wall': 'اختر موقعًا للعروض',
    'Open a partner with the rewards you like.': 'اختر شريكًا يقدم المكافآت المناسبة لك.',
    'Complete a task': 'أكمل المهمة',
    'Follow the listed steps using the same device.': 'اتبع الخطوات الموضحة باستخدام الجهاز نفسه.',
    'Get credited': 'استلم مكافأتك',
    'Your reward is added after verification.': 'تُضاف مكافأتك بعد التحقق من إكمال المهمة.',
    'Automatic reward crediting': 'إضافة المكافآت تلقائيًا',
    'Secure postbacks': 'إشعارات آمنة من الشركاء',
    'When you complete a task on a partner wall, the partner sends a verified postback to bein cash and your reward is added to your balance automatically. If a partner needs to review a completion first, it will appear after it is verified. Always open the wall from this page and complete the offer on the same device.': 'عند إكمال مهمة على موقع أحد الشركاء، يرسل الشريك تأكيدًا موثوقًا إلى bein cash وتُضاف المكافأة إلى رصيدك تلقائيًا. إذا احتاجت المهمة إلى مراجعة، فستظهر المكافأة بعد التحقق منها. افتح موقع العروض دائمًا من هذه الصفحة وأكمل المهمة باستخدام الجهاز نفسه.',
    'No offer walls available': 'لا توجد مواقع عروض متاحة',
    'Your admin has not enabled any offer wall partners yet. Please check back soon.': 'لم تُفعّل الإدارة أي شركاء عروض بعد. يُرجى المحاولة لاحقًا.',
    'Live partners': 'الشركاء المتاحون',
    'Open wall': 'فتح موقع العروض',
    'Opening…': 'جارٍ الفتح…',
    'Fast tracking': 'تتبّع سريع',
    'Popular': 'شائع',
    'Survey rewards': 'مكافآت الاستطلاعات',
    'Verified': 'موثوق',
    'High rewards': 'مكافآت مرتفعة',
    'New': 'جديد',
    'Mobile offers': 'عروض الهاتف',
    'Top': 'مميز',
    'Offerwall partner': 'شريك عروض',
    'Offerwall': 'موقع عروض',
    'Live': 'متاح',
    'Games, app installs, surveys, and special promotions updated every day.': 'ألعاب وتثبيت تطبيقات واستطلاعات وعروض خاصة تتجدد كل يوم.',
    'Answer short surveys matched to your profile and receive points quickly.': 'أجب عن استطلاعات قصيرة تناسب ملفك الشخصي واحصل على النقاط.',
    'Discover app trials, shopping tasks, and high value limited time offers.': 'اكتشف تجارب التطبيقات ومهام التسوق والعروض المحدودة ذات المكافآت المرتفعة.',
    'Complete app installs, games, and tasks from Torox.': 'أكمل تثبيت التطبيقات والألعاب والمهام من Torox.',
    'More offers from our partner network.': 'المزيد من العروض من شبكة شركائنا.',
    'Choose a payout method and withdraw your available balance.': 'اختر طريقة السحب واسحب رصيدك المتاح.',
    'Secure payouts': 'سحوبات آمنة',
    'Available balance': 'الرصيد المتاح',
    'Holding balance': 'الرصيد المحجوز',
    'Minimum payout': 'الحد الأدنى للسحب',
    'Request a payout': 'طلب سحب',
    'Not eligible': 'غير مؤهل للسحب',
    'Eligible': 'مؤهل للسحب',
    'Ready to withdraw': 'جاهز للسحب',
    'Payout method': 'طريقة السحب',
    'Bank transfer': 'تحويل بنكي',
    'Gift card': 'بطاقة هدايا',
    'Payment account': 'حساب استلام الأموال',
    'Amount (USD)': 'المبلغ (دولار أمريكي)',
    'Request payout': 'إرسال طلب السحب',
    'Requests are reserved from your available balance immediately and reviewed by our team. Approved payouts are marked as paid once the transfer is sent.': 'يُحجز مبلغ الطلب من رصيدك فورًا ويراجعه فريقنا. تُحدّث حالة السحب إلى «مدفوع» بعد إرسال التحويل.',
    'Payout details': 'تفاصيل السحب',
    'Complete offers and reach the minimum balance to unlock your first payout.': 'أكمل العروض وحقق الحد الأدنى للرصيد لتتمكن من طلب أول سحب.',
    'Earn rewards': 'اربح المكافآت',
    'Finish an offer from the earning area.': 'أكمل عرضًا من قسم الربح.',
    'Reach': 'اجمع',
    'Your balance becomes available for payout.': 'يصبح رصيدك متاحًا للسحب.',
    'Choose a method': 'اختر طريقة السحب',
    'Requests are reviewed before processing.': 'تُراجع الطلبات قبل تنفيذها.',
    'Get paid': 'استلم أرباحك',
    'Once marked as paid, the payout appears in your transactions.': 'بعد تأكيد الدفع، يظهر السحب في سجل معاملاتك.',
    'Payout history': 'سجل السحوبات',
    'Latest activity': 'أحدث النشاطات',
    'Date': 'التاريخ', 'Method': 'الطريقة', 'Account': 'الحساب', 'Amount': 'المبلغ', 'Status': 'الحالة',
    'Loading payout history…': 'جارٍ تحميل سجل السحوبات…',
    'Your PayPal email or wallet address': 'بريد باي بال أو عنوان المحفظة',
    'PayPal email': 'بريد باي بال',
    'Bitcoin wallet address': 'عنوان محفظة بيتكوين',
    'Bank account details': 'بيانات الحساب البنكي',
    'Gift card email': 'بريد استلام بطاقة الهدية',
    'bc1… or wallet address': 'bc1… أو عنوان المحفظة',
    'Account name, IBAN, or account number': 'اسم صاحب الحساب أو IBAN أو رقم الحساب',
    'Your payment account details': 'بيانات حساب استلام الأموال',
    'Receive your payout at a PayPal email address.': 'استلم أرباحك عبر بريد حساب باي بال.',
    'Receive your payout at a Bitcoin wallet address.': 'استلم أرباحك في محفظة بيتكوين.',
    'Receive your payout in a bank account.': 'استلم أرباحك في حسابك البنكي.',
    'Receive a digital gift card by email.': 'استلم بطاقة هدايا رقمية عبر البريد الإلكتروني.',
    'No withdrawal methods available': 'لا توجد طرق سحب متاحة',
    'No withdrawal method is available': 'لا توجد طريقة سحب متاحة',
    'No withdrawal method is available right now.': 'لا توجد طريقة سحب متاحة حاليًا.',
    'Unavailable': 'غير متاح',
    'No payouts yet.': 'لا توجد سحوبات بعد.',
    'No payouts in preview mode.': 'لا توجد سحوبات في وضع المعاينة.',
    'Payout request submitted. You can track its status below.': 'تم إرسال طلب السحب. يمكنك متابعة حالته أدناه.',
    'Payout request submitted': 'تم إرسال طلب السحب',
    'Submitting…': 'جارٍ الإرسال…',
    'Top earners in the bein cash community. Names are partially hidden for privacy.': 'الأعضاء الأكثر ربحًا في مجتمع bein cash. تُخفى بعض أجزاء الأسماء لحماية الخصوصية.',
    'Top 10': 'أفضل 10 أعضاء',
    'Highest lifetime earnings': 'أعلى إجمالي أرباح',
    'All time': 'كل الأوقات',
    'Rank': 'الترتيب', 'Member': 'العضو',
    'Loading leaderboard…': 'جارٍ تحميل قائمة المتصدرين…',
    'Want to climb the board?': 'هل تريد التقدم في القائمة؟',
    'Tips': 'نصائح',
    'Complete offers daily': 'أكمل العروض يوميًا',
    'New offers from partners are added regularly.': 'تُضاف عروض جديدة من الشركاء باستمرار.',
    'Invite friends': 'ادعُ أصدقاءك',
    'Earn 5% lifetime commission on their rewards.': 'اربح عمولة 5% على مكافآتهم مدى الحياة.',
    'Keep your streak': 'حافظ على الاستمرارية',
    'Stay active and unlock milestones in Rewards.': 'حافظ على نشاطك وحقق الإنجازات في قسم المكافآت.',
    'No earners yet. Complete your first verified offer to appear here.': 'لا توجد أرباح بعد. أكمل أول عرض موثوق لتظهر هنا.',
    'Manage your account information and review your progress.': 'أدر معلومات حسابك وتابع تقدمك.',
    'Active member': 'عضو نشط',
    'Country': 'الدولة',
    'Select your country': 'اختر دولتك',
    'United States': 'الولايات المتحدة', 'Canada': 'كندا', 'United Kingdom': 'المملكة المتحدة', 'Australia': 'أستراليا', 'Germany': 'ألمانيا', 'France': 'فرنسا', 'Saudi Arabia': 'السعودية', 'United Arab Emirates': 'الإمارات العربية المتحدة', 'Egypt': 'مصر', 'India': 'الهند', 'Other': 'أخرى',
    'Save changes': 'حفظ التغييرات',
    'Account summary': 'ملخص الحساب',
    'Total rewards earned': 'إجمالي المكافآت المكتسبة',
    'Completed offers': 'العروض المكتملة',
    'Verified activities': 'الأنشطة المؤكدة',
    'Share to earn commission': 'شارك واربح عمولة',
    'Referral rate': 'نسبة الإحالة',
    'Lifetime commission': 'عمولة مدى الحياة',
    'Open account settings': 'فتح إعدادات الحساب',
    'Invite friends and earn': 'ادعُ أصدقاءك واربح',
    'of their eligible rewards for life.': 'من مكافآتهم المؤهلة مدى الحياة.',
    'Total referrals': 'إجمالي الإحالات',
    'Active referrals': 'الإحالات النشطة',
    'Commission rate': 'نسبة العمولة',
    'Share this link with friends. When they join and complete offers, you receive commission automatically.': 'شارك الرابط مع أصدقائك. عندما ينضمون ويكملون العروض، تحصل على العمولة تلقائيًا.',
    'Your referral code:': 'كود الإحالة الخاص بك:',
    'Share invite link': 'مشاركة رابط الدعوة',
    'Invite and earn': 'ادعُ واربح',
    '3 steps': '3 خطوات',
    'Share your link': 'شارك رابطك',
    'Send it to friends or post it on your channels.': 'أرسله إلى أصدقائك أو انشره على قنواتك.',
    'Your friend joins': 'ينضم صديقك',
    'They create a bein cash account through your link.': 'ينشئ حساب bein cash من خلال رابطك.',
    'Earn commission': 'اربح عمولة',
    'Receive 5% of eligible completed rewards, credited instantly.': 'احصل على 5% من المكافآت المؤهلة المكتملة، وتُضاف فورًا إلى رصيدك.',
    'Referral activity': 'نشاط الإحالات',
    'Latest referrals': 'أحدث الإحالات',
    'Joined': 'تاريخ الانضمام', 'Earnings': 'الأرباح',
    'Loading referrals…': 'جارٍ تحميل الإحالات…',
    'No referrals yet. Share your link to start earning commission.': 'لا توجد إحالات بعد. شارك رابطك لبدء ربح العمولة.',
    'Join bein cash and start earning rewards.': 'انضم إلى bein cash وابدأ ربح المكافآت.',
    'Keep your momentum going and unlock more account benefits.': 'واصل نشاطك وافتح المزيد من مزايا الحساب.',
    'Your progress': 'تقدمك',
    'Complete and get an approved offer each day to build your streak.': 'أكمل عرضًا واحصل على الموافقة عليه كل يوم للحفاظ على الاستمرارية.',
    'Approved offers': 'العروض المعتمدة',
    'Every verified offer moves you closer to the next milestone.': 'كل عرض موثوق يقرّبك من الإنجاز التالي.',
    'Total rewards credited to your account since you joined.': 'إجمالي المكافآت المضافة إلى حسابك منذ انضمامك.',
    'Your reward progress': 'تقدم المكافآت',
    'Complete your first offer to start earning rewards.': 'أكمل أول عرض لبدء ربح المكافآت.',
    'Explore offer walls': 'استكشف مواقع العروض',
    'Milestones': 'الإنجازات',
    'Unlock as you earn': 'حققها مع زيادة أرباحك',
    'Loading milestones…': 'جارٍ تحميل الإنجازات…',
    'Top earners': 'الأكثر ربحًا',
    'Full leaderboard': 'قائمة المتصدرين كاملة',
    'Unlocked': 'مكتمل',
    'Locked': 'غير مكتمل',
    'Control notifications, security, and account preferences.': 'تحكم في الإشعارات والأمان وتفضيلات حسابك.',
    'Back to profile': 'العودة إلى الملف الشخصي',
    'Preferences': 'التفضيلات',
    'Email notifications': 'إشعارات البريد الإلكتروني',
    'Receive updates about offers and payouts.': 'تلقَّ تحديثات العروض والسحوبات.',
    'Offer alerts': 'تنبيهات العروض',
    'Get notified about new high value offers.': 'تلقَّ إشعارات بالعروض الجديدة ذات المكافآت المرتفعة.',
    'Weekly summary': 'الملخص الأسبوعي',
    'Receive a weekly earnings summary.': 'تلقَّ ملخصًا أسبوعيًا لأرباحك.',
    'Security': 'الأمان',
    'Current password': 'كلمة المرور الحالية',
    'New password': 'كلمة المرور الجديدة',
    'Confirm new password': 'تأكيد كلمة المرور الجديدة',
    'Update password': 'تحديث كلمة المرور',
    'Cancel': 'إلغاء',
    'Use at least 8 characters.': 'استخدم 8 أحرف على الأقل.',
    'Change': 'تغيير',
    'Two factor authentication': 'التحقق بخطوتين',
    'Add another layer of protection.': 'أضف طبقة حماية أخرى.',
    'Set up': 'إعداد',
    'Active sessions': 'الجلسات النشطة',
    'Signed in on this browser.': 'أنت مسجّل الدخول على هذا المتصفح.',
    'Danger zone': 'إجراءات الحساب الحساسة',
    'Careful': 'انتبه',
    'Deleting your account removes your profile, balances, and activity history. Contact support to request account deletion.': 'حذف الحساب يزيل ملفك الشخصي وأرصدتك وسجل نشاطك. تواصل مع الدعم لطلب حذف الحساب.',
    'Contact support': 'التواصل مع الدعم',
    'Delete account': 'حذف الحساب',
    'Questions about an offer, a payout, or your account? Send us a message.': 'لديك سؤال عن عرض أو سحب أو حسابك؟ أرسل لنا رسالة.',
    'We reply by email': 'نرد عبر البريد الإلكتروني',
    'Open a support ticket': 'فتح تذكرة دعم',
    'Subject': 'الموضوع',
    'Payout question': 'استفسار عن السحب',
    'Offer not credited': 'مكافأة عرض لم تُضف',
    'Account access': 'الوصول إلى الحساب',
    'Referral commission': 'عمولة الإحالات',
    'Message': 'الرسالة',
    'Submit ticket': 'إرسال التذكرة',
    'Your ticket has been received. We will reply to your account email.': 'تم استلام تذكرتك. سنرد على البريد الإلكتروني لحسابك.',
    'Frequently asked questions': 'الأسئلة الشائعة',
    'Quick answers': 'إجابات سريعة',
    'When are payouts processed?': 'متى تُنفّذ السحوبات؟',
    'Requests are reviewed in order. PayPal and crypto payouts are usually handled within 24–48 hours after approval.': 'تُراجع الطلبات بالترتيب. تُنفّذ سحوبات باي بال والعملات الرقمية عادة خلال 24 إلى 48 ساعة بعد الموافقة.',
    'Why is my offer still pending?': 'لماذا لا يزال عرضي قيد الانتظار؟',
    'Offers are verified before rewards are credited. You can follow the status on the Offers page and in Transactions.': 'يُتحقق من العروض قبل إضافة المكافآت. يمكنك متابعة الحالة في صفحة العروض وسجل المعاملات.',
    'How do referral commissions work?': 'كيف تعمل عمولات الإحالة؟',
    'You earn 5% of every approved reward completed by friends who joined with your link, for life.': 'تربح 5% من كل مكافأة معتمدة لأصدقائك الذين انضموا عبر رابطك، مدى الحياة.',
    'What is the minimum payout?': 'ما الحد الأدنى للسحب؟',
    'The minimum payout is': 'الحد الأدنى للسحب هو',
    '. You can request a payout from the Cash out page.': '. يمكنك طلب السحب من صفحة سحب الأرباح.',
    'Go to Cash out': 'الانتقال إلى سحب الأرباح',
    'Describe your issue in detail. Include offer names or payout IDs when relevant.': 'اشرح المشكلة بالتفصيل مع ذكر أسماء العروض أو أرقام طلبات السحب عند الحاجة.',
    'Every reward, commission, and payout recorded on your account.': 'كل مكافأة وعمولة وسحب مسجّل في حسابك.',
    'Available': 'المتاح', 'Holding': 'المحجوز',
    'Transaction history': 'سجل المعاملات',
    'Latest 100': 'أحدث 100 معاملة',
    'Type': 'النوع', 'Description': 'الوصف',
    'Loading transactions…': 'جارٍ تحميل المعاملات…',
    'Offer reward': 'مكافأة عرض',
    'Offerwall reward': 'مكافأة موقع عروض',
    'Payout request': 'طلب سحب',
    'Payout paid': 'سحب مدفوع',
    'Payout refund': 'إعادة مبلغ السحب',
    'No transactions yet.': 'لا توجد معاملات بعد.',
    'No transactions in preview mode. Run the server to track real rewards and payouts.': 'لا توجد معاملات في وضع المعاينة. شغّل الخادم لمتابعة المكافآت والسحوبات الفعلية.',
    'Completions': 'العروض المكتملة',
    'Users': 'الأعضاء',
    'Tickets': 'تذاكر الدعم',
    'Total users': 'إجمالي الأعضاء',
    'Active users': 'الأعضاء النشطون',
    'Pending payouts': 'السحوبات قيد الانتظار',
    'Pending completions': 'العروض قيد المراجعة',
    'Total paid out': 'إجمالي المدفوعات',
    'User balance liability': 'إجمالي أرصدة الأعضاء المستحقة',
    'Pending payout amount': 'قيمة السحوبات قيد الانتظار',
    'Open tickets': 'التذاكر المفتوحة',
    'How payouts work': 'كيف تعمل السحوبات؟',
    '3-step flow': '3 خطوات',
    'Member requests payout': 'العضو يطلب السحب',
    'Amount is reserved from their available balance and held as pending.': 'يُحجز المبلغ من الرصيد المتاح ويظل قيد الانتظار.',
    'Admin approves': 'الإدارة توافق',
    'Send the money using your payout provider, then mark it paid.': 'أرسل المبلغ باستخدام مزود الدفع، ثم أكّد إتمام الدفع.',
    'Mark as paid': 'تأكيد الدفع',
    'Holding balance clears and the payout is logged in transactions.': 'يُخصم المبلغ من الرصيد المحجوز ويُسجل السحب في المعاملات.',
    'Add withdrawal method': 'إضافة طريقة سحب',
    'Method name': 'اسم الطريقة',
    'Method key': 'معرّف الطريقة',
    'Minimum withdrawal (USD)': 'الحد الأدنى للسحب (دولار)',
    'Display order': 'ترتيب العرض',
    'Account field label': 'اسم حقل حساب الاستلام',
    'Account placeholder': 'مثال لبيانات الحساب',
    'Icon': 'الأيقونة',
    'Enabled on member Cash out page': 'تفعيل الطريقة في صفحة سحب الأعضاء',
    'Add method': 'إضافة الطريقة',
    'Cancel edit': 'إلغاء التعديل',
    'Withdrawal methods': 'طرق السحب',
    'Minimum': 'الحد الأدنى',
    'Action': 'الإجراء', 'Actions': 'الإجراءات',
    'Loading withdrawal methods…': 'جارٍ تحميل طرق السحب…',
    "Enabled methods appear automatically on the member Cash out page. The selected method's minimum is enforced by the server.": 'تظهر الطرق المفعّلة تلقائيًا في صفحة سحب الأعضاء، ويطبّق الخادم الحد الأدنى المحدد لكل طريقة.',
    'Payout requests': 'طلبات السحب',
    'All statuses': 'كل الحالات',
    'Pending': 'قيد الانتظار', 'Approved': 'معتمد', 'Paid': 'مدفوع', 'Rejected': 'مرفوض', 'Completed': 'مكتمل', 'Processing': 'قيد المعالجة', 'Active': 'نشط', 'Disabled': 'معطّل', 'Suspended': 'موقوف', 'Closed': 'مغلق',
    'ID': 'الرقم', 'Requested': 'تاريخ الطلب',
    'Loading withdrawals…': 'جارٍ تحميل السحوبات…',
    'Offer completions': 'إكمال العروض',
    'Offer': 'العرض', 'Provider': 'المزود', 'Reward': 'المكافأة',
    'Loading completions…': 'جارٍ تحميل العروض المكتملة…',
    "Approving a completion credits the member's available balance, adds to lifetime earnings, and pays 5% commission to their referrer (if any).": 'الموافقة على العرض تضيف المكافأة إلى الرصيد المتاح وإجمالي الأرباح، وتمنح صاحب الإحالة عمولة 5% إن وُجد.',
    'Members': 'الأعضاء', 'Search': 'بحث', 'Name': 'الاسم', 'Role': 'الصلاحية', 'Lifetime': 'الإجمالي',
    'Loading users…': 'جارٍ تحميل الأعضاء…',
    'Add an offer wall partner': 'إضافة شريك عروض',
    'Provider network': 'شبكة المزود',
    'Custom offerwall': 'موقع عروض مخصص',
    'Display name': 'الاسم المعروض',
    'Wall code / App ID': 'كود الموقع / معرّف التطبيق',
    'API / App token': 'رمز API / التطبيق',
    'App secret / signing key': 'سر التطبيق / مفتاح التوقيع',
    'Custom wall URL template': 'قالب رابط موقع العروض المخصص',
    'Placeholders:': 'المتغيرات:',
    'Points per $1': 'النقاط لكل دولار',
    'Reward sent as': 'وحدة المكافأة الواردة',
    'Points (convert)': 'نقاط (تُحوّل إلى دولار)',
    'USD dollars': 'دولار أمريكي', 'Cents': 'سنتات', 'USD': 'دولار',
    'Card description': 'وصف البطاقة',
    'Display options': 'خيارات العرض',
    'Tag': 'وسم', 'Badge': 'شارة', 'Accent': 'لون التمييز',
    'Purple': 'بنفسجي', 'Green': 'أخضر', 'Orange': 'برتقالي',
    'Enabled on Offer walls page': 'التفعيل في صفحة مواقع العروض',
    'Add provider': 'إضافة المزود',
    'Offerwall providers': 'مزودو مواقع العروض',
    'Loading providers…': 'جارٍ تحميل المزودين…',
    "Add your network's wall code / app ID and credentials, then paste the callback URL into the provider dashboard. Rewards are credited to members automatically when the provider sends a postback.": 'أضف كود الموقع أو معرّف التطبيق وبيانات الدخول، ثم الصق رابط الإشعار في لوحة المزود. تُضاف مكافآت الأعضاء تلقائيًا عند وصول إشعار إكمال العرض.',
    'and': 'و',
    "verify the provider's signature; other networks use the private callback link shown here.": 'يتحققان من توقيع المزود؛ وتستخدم الشبكات الأخرى رابط الإشعار الخاص الموضح هنا.',
    'Support tickets': 'تذاكر الدعم',
    'Latest 200': 'أحدث 200 تذكرة',
    'Loading tickets…': 'جارٍ تحميل التذاكر…',
    'e.g. PayPal': 'مثل: PayPal',
    'paypal (auto-generated)': 'paypal (يُنشأ تلقائيًا)',
    'Shown to members on Cash out.': 'يظهر للأعضاء في صفحة السحب.',
    'Filter withdrawals by status': 'تصفية السحوبات حسب الحالة',
    'Filter completions by status': 'تصفية العروض المكتملة حسب الحالة',
    'Search name or email': 'ابحث بالاسم أو البريد الإلكتروني',
    'Search users': 'البحث عن الأعضاء',
    'e.g. BitLabs': 'مثل: BitLabs',
    'From your provider dashboard': 'من لوحة تحكم المزود',
    'Leave blank to keep existing': 'اتركه فارغًا للاحتفاظ بالقيمة الحالية',
    'Shown to members on the Offer walls page.': 'يظهر للأعضاء في صفحة مواقع العروض.',
    'Edit': 'تعديل', 'Enable': 'تفعيل', 'Disable': 'تعطيل', 'Approve': 'موافقة', 'Mark paid': 'تأكيد الدفع', 'Reject': 'رفض', 'Suspend': 'إيقاف', 'Activate': 'تنشيط', 'Close': 'إغلاق', 'User': 'عضو',
    'Callback': 'رابط الإشعار',
    'Copy callback URL': 'نسخ رابط الإشعار',
    'Callback URL copied': 'تم نسخ رابط الإشعار',
    'No withdrawal methods configured yet.': 'لم تُضف طرق سحب بعد.',
    'No payout requests match this filter.': 'لا توجد طلبات سحب تطابق التصفية.',
    'No completions match this filter.': 'لا توجد عروض مكتملة تطابق التصفية.',
    'No users found.': 'لم يُعثر على أعضاء.',
    'No offerwall providers configured yet.': 'لم تُضف مزودي عروض بعد.',
    'No support tickets yet.': 'لا توجد تذاكر دعم بعد.',
    'App ID (optional)': 'معرّف التطبيق (اختياري)',
    'App token / API token': 'رمز التطبيق / API',
    'Required for BitLabs': 'مطلوب لشبكة BitLabs',
    'App secret': 'سر التطبيق',
    'Required for callback verification': 'مطلوب للتحقق من إشعارات المكافآت',
    'Wall code': 'كود موقع العروض',
    'API token (optional)': 'رمز API (اختياري)',
    'Shared key (optional)': 'المفتاح المشترك (اختياري)',
    'AdSlot ID': 'معرّف المساحة الإعلانية',
    'From the Web Offerwall link': 'من رابط موقع العروض',
    'HMAC key (optional)': 'مفتاح HMAC (اختياري)',
    'Placement ID': 'معرّف الموضع',
    'Your placement / app ID': 'معرّف الموضع / التطبيق',
    'App token': 'رمز التطبيق',
    'Required for Torox': 'مطلوب لشبكة Torox',
    'Placement key': 'مفتاح الموضع',
    'Required for callback signatures': 'مطلوب للتحقق من توقيع الإشعارات',
    'App ID / key (optional)': 'معرّف / مفتاح التطبيق (اختياري)',
    'Shared secret (optional)': 'السر المشترك (اختياري)',
    'Withdrawal method added': 'تمت إضافة طريقة السحب',
    'Withdrawal method updated': 'تم تحديث طريقة السحب',
    'Offer wall provider added': 'تمت إضافة مزود العروض',
    'Offer wall provider updated': 'تم تحديث مزود العروض',
    'Provider added': 'تمت إضافة المزود',
    'Provider updated': 'تم تحديث المزود',
    'Sending…': 'جارٍ الإرسال…', 'Saving…': 'جارٍ الحفظ…', 'Adding…': 'جارٍ الإضافة…', 'Updating…': 'جارٍ التحديث…', 'Signing in…': 'جارٍ تسجيل الدخول…', 'Creating account…': 'جارٍ إنشاء الحساب…', 'Please wait…': 'يُرجى الانتظار…',
    'Enter your full name.': 'أدخل اسمك الكامل.',
    'Enter your full name': 'أدخل اسمك الكامل',
    'Enter a valid email address.': 'أدخل بريدًا إلكترونيًا صحيحًا.',
    'Enter a valid email address': 'أدخل بريدًا إلكترونيًا صحيحًا',
    'Enter your email and password.': 'أدخل البريد الإلكتروني وكلمة المرور.',
    'Enter your email and password': 'أدخل البريد الإلكتروني وكلمة المرور',
    'Enter your administrator email and password.': 'أدخل بريد المسؤول وكلمة المرور.',
    'Enter your administrator email and password': 'أدخل بريد المسؤول وكلمة المرور',
    'Email or password is incorrect': 'البريد الإلكتروني أو كلمة المرور غير صحيحة',
    'Please accept the terms to continue.': 'يُرجى الموافقة على الشروط للمتابعة.',
    'Please sign in to continue': 'يُرجى تسجيل الدخول للمتابعة',
    'Not signed in': 'لم يتم تسجيل الدخول',
    'Administrator access required': 'هذه الصفحة مخصصة لمسؤولي الإدارة',
    'This account is suspended. Contact support.': 'هذا الحساب موقوف. تواصل مع الدعم.',
    'This administrator account is suspended.': 'حساب الإدارة هذا موقوف.',
    'Current password is incorrect': 'كلمة المرور الحالية غير صحيحة',
    'New password must be at least 8 characters.': 'يجب ألا تقل كلمة المرور الجديدة عن 8 أحرف.',
    'The new passwords do not match.': 'كلمتا المرور الجديدتان غير متطابقتين.',
    'Please enter at least 10 characters.': 'يُرجى إدخال 10 أحرف على الأقل.',
    'Enter a subject between 5 and 120 characters': 'أدخل موضوعًا يتراوح بين 5 و120 حرفًا',
    'Enter a message between 10 and 2000 characters': 'أدخل رسالة يتراوح طولها بين 10 و2000 حرف',
    'Enter a withdrawal method name': 'أدخل اسم طريقة السحب',
    'Use a valid method key': 'أدخل معرّفًا صحيحًا للطريقة',
    'Enter the account field label': 'أدخل اسم حقل حساب الاستلام',
    'Enter a valid minimum withdrawal': 'أدخل حدًا أدنى صحيحًا للسحب',
    'Enter a valid display order': 'أدخل ترتيب عرض صحيحًا',
    'A withdrawal method with this key already exists': 'توجد طريقة سحب بهذا المعرّف بالفعل',
    'Withdrawal method not found': 'لم يُعثر على طريقة السحب',
    'Choose an available withdrawal method': 'اختر طريقة سحب متاحة',
    'Enter the payout account details': 'أدخل بيانات حساب استلام الأموال',
    'Enter your payment account details.': 'أدخل بيانات حساب استلام الأموال.',
    'Enter a valid amount': 'أدخل مبلغًا صحيحًا',
    'Your available balance is not enough for this payout': 'رصيدك المتاح لا يكفي لهذا السحب',
    'Your available balance is not enough.': 'رصيدك المتاح غير كافٍ.',
    'You already have a payout request in progress': 'لديك طلب سحب قيد التنفيذ بالفعل',
    'You already have a payout request in progress.': 'لديك طلب سحب قيد التنفيذ بالفعل.',
    'Too many requests. Please slow down.': 'عدد الطلبات كبير. يُرجى المحاولة بعد قليل.',
    'Too many attempts. Please try again later.': 'محاولات كثيرة. يُرجى المحاولة لاحقًا.',
    'Too many payout requests. Please try again later.': 'طلبات سحب كثيرة. يُرجى المحاولة لاحقًا.',
    'Something went wrong on the server.': 'حدث خطأ في الخادم. يُرجى المحاولة لاحقًا.',
    'Request failed': 'تعذر تنفيذ الطلب',
    'Failed to fetch': 'تعذر الاتصال بالخادم. تحقق من اتصالك بالإنترنت.',
    'Account created. You can log in now.': 'تم إنشاء الحساب. يمكنك تسجيل الدخول الآن.',
    'Profile updated successfully': 'تم تحديث الملف الشخصي',
    'Password updated successfully': 'تم تحديث كلمة المرور',
    'Preference saved': 'تم حفظ التفضيل',
    'Support ticket submitted': 'تم إرسال تذكرة الدعم',
    'Saved successfully': 'تم الحفظ بنجاح',
    'Copied to clipboard': 'تم النسخ',
    'Referral link copied': 'تم نسخ رابط الإحالة',
    'Copy failed. Select the text manually.': 'تعذر النسخ. حدّد النص وانسخه يدويًا.',
    'Copy failed. Select the text and copy manually.': 'تعذر النسخ. حدّد النص وانسخه يدويًا.',
    'This control is not available yet.': 'هذه الميزة غير متاحة حاليًا.',
    'You have no new notifications': 'ليس لديك إشعارات جديدة',
    'Chat support is coming soon. Use the Support page in the meantime.': 'ستتوفر المحادثة قريبًا. يمكنك استخدام صفحة الدعم الآن.',
    'Notifications': 'الإشعارات',
    'bein cash home': 'الصفحة الرئيسية لـ bein cash',
    'Open balance and withdraw page': 'عرض الرصيد وسحب الأرباح',
    'Open profile': 'فتح الملف الشخصي',
    'Seven day streak': 'الاستمرارية على مدار سبعة أيام',
    'Referral link': 'رابط الإحالة',
    'Account balances': 'أرصدة الحساب',
    'Weekly earnings chart': 'رسم الأرباح الأسبوعية',
    'Dashboard navigation': 'التنقل بين صفحات الحساب',
    'Open chat': 'فتح المحادثة',
    'Toggle email notifications': 'تغيير إشعارات البريد الإلكتروني',
    'Toggle offer alerts': 'تغيير تنبيهات العروض',
    'Toggle weekly summary': 'تغيير الملخص الأسبوعي',
    'Redirecting to': 'جارٍ الانتقال إلى',
    'Could not load dashboard data': 'تعذر تحميل بيانات لوحة الحساب',
    'Could not load admin data': 'تعذر تحميل بيانات الإدارة',
    'Could not load withdrawal methods': 'تعذر تحميل طرق السحب',
    'Could not load payouts.': 'تعذر تحميل السحوبات.',
    'Could not load payout history.': 'تعذر تحميل سجل السحوبات.',
    'Could not load referrals.': 'تعذر تحميل الإحالات.',
    'Could not load transactions.': 'تعذر تحميل المعاملات.',
    'Could not load leaderboard.': 'تعذر تحميل قائمة المتصدرين.',
    'Could not load rewards.': 'تعذر تحميل المكافآت.',
    'Could not load offer walls.': 'تعذر تحميل مواقع العروض.',
    'Could not open offer wall.': 'تعذر فتح موقع العروض.',
    'Could not save the withdrawal method': 'تعذر حفظ طريقة السحب',
    'Could not save the preference': 'تعذر حفظ التفضيل',
    'Could not update the password.': 'تعذر تحديث كلمة المرور.',
    'Could not update your profile.': 'تعذر تحديث الملف الشخصي.',
    'Could not submit your ticket.': 'تعذر إرسال تذكرة الدعم.',
    'Could not submit your payout.': 'تعذر إرسال طلب السحب.',
    'Live server required to load this data.': 'يلزم الاتصال بالخادم لتحميل البيانات.',
    'Live server required to load support tickets.': 'يلزم الاتصال بالخادم لتحميل تذاكر الدعم.',
    'Preview mode: opening the demo dashboard': 'وضع المعاينة: جارٍ فتح لوحة الحساب التجريبية',
    'Preview mode: start the Node server to use the admin panel': 'وضع المعاينة: شغّل خادم Node لاستخدام لوحة الإدارة',
    'Password updated in preview mode': 'تم تحديث كلمة المرور في وضع المعاينة',
    'Enter a provider name': 'أدخل اسم المزود',
    'Choose a valid offerwall provider type': 'اختر نوعًا صحيحًا لمزود العروض',
    'Choose a valid reward unit': 'اختر وحدة مكافأة صحيحة',
    'Choose a valid card accent': 'اختر لونًا صحيحًا للبطاقة',
    'Points per $1 must be greater than 0': 'يجب أن يزيد عدد النقاط لكل دولار عن صفر',
    'Sort order must be a whole number': 'يجب أن يكون ترتيب العرض عددًا صحيحًا',
    'Offerwall provider not found': 'لم يُعثر على مزود العروض',
    'Offerwall not found or disabled': 'موقع العروض غير موجود أو معطّل',
    'Only pending withdrawals can be approved': 'يمكن الموافقة على السحوبات قيد الانتظار فقط',
    'Approve the withdrawal before marking it paid': 'وافق على السحب قبل تأكيد الدفع',
    'This withdrawal cannot be rejected': 'لا يمكن رفض هذا السحب',
    'Only pending completions can be approved': 'يمكن الموافقة على العروض قيد الانتظار فقط',
    'Only pending completions can be rejected': 'يمكن رفض العروض قيد الانتظار فقط',
    'You cannot change your own status': 'لا يمكنك تغيير حالة حسابك',
    'User not found': 'لم يُعثر على العضو',
    'Invalid status': 'حالة غير صحيحة',
    'Withdrawal not found': 'لم يُعثر على طلب السحب',
    'Completion not found': 'لم يُعثر على العرض المكتمل',
    'Ticket not found': 'لم يُعثر على تذكرة الدعم',
    'Below minimum': 'أقل من الحد الأدنى',
    'Preview': 'معاينة',
    'No payout requests yet.': 'لا توجد طلبات سحب بعد.',
    'No payout requests yet. Connect the live server to withdraw real balances.': 'لا توجد طلبات سحب بعد. اتصل بالخادم لسحب الأرصدة الفعلية.',
    'Enter your payout account details.': 'أدخل بيانات حساب استلام الأموال.',
    'Your available balance is not enough for this payout.': 'رصيدك المتاح لا يكفي لهذا السحب.',
    'Could not submit the payout request.': 'تعذر إرسال طلب السحب.',
    'No earners yet. Be the first on the leaderboard!': 'لا توجد أرباح بعد. كن أول المتصدرين!',
    'You reached every milestone. Amazing work!': 'حققت جميع الإنجازات!',
    'No offer walls are live yet': 'لا توجد مواقع عروض مفعّلة حاليًا',
    'New trusted partners are added regularly. Check back soon.': 'نضيف شركاء موثوقين باستمرار. تابعنا قريبًا.',
    'Offer walls are unavailable': 'مواقع العروض غير متاحة',
    'Please refresh the page in a moment.': 'يُرجى تحديث الصفحة بعد قليل.',
    'Opening wall…': 'جارٍ فتح موقع العروض…',
    'Wall opened': 'تم فتح موقع العروض',
    'This offerwall did not return a link. Please try again.': 'لم يُرجع موقع العروض رابطًا. يُرجى المحاولة مجددًا.',
    'Could not open this offerwall right now': 'تعذر فتح موقع العروض حاليًا',
    'Could not load rewards': 'تعذر تحميل المكافآت',
    'Could not save the offerwall provider': 'تعذر حفظ مزود العروض',
    'Offerwall provider added': 'تمت إضافة مزود العروض',
    'Offerwall provider updated': 'تم تحديث مزود العروض',
    'Admin data refreshed': 'تم تحديث بيانات الإدارة',
    'Action failed': 'تعذر تنفيذ الإجراء',
    'marked as paid': 'تم الدفع',
    'rejected and refunded': 'مرفوض مع إعادة المبلغ',
    'Preview mode: the admin panel connects to the live Node backend. Start the server (see server/README) and log in with an administrator account to approve payouts and offers.': 'وضع المعاينة: تتصل لوحة الإدارة بخادم Node. شغّل الخادم وسجّل الدخول بحساب إدارة للموافقة على السحوبات والعروض.',
    'First reward': 'أول مكافأة',
    'Getting started': 'البداية',
    'Rising earner': 'نمو الأرباح',
    'Pro earner': 'عضو محترف',
    'Power earner': 'أرباح مميزة',
    'First offer': 'أول عرض',
    'First $1': 'أول دولار',
    'First $10': 'أول 10 دولارات',
    'First $50': 'أول 50 دولارًا',
    'First $100': 'أول 100 دولار',
    'First $1 earned': 'ربح أول دولار',
    'Starter badge': 'شارة البداية',
    'Payout unlocked': 'إتاحة السحب',
    'Priority support': 'أولوية الدعم',
    'VIP status': 'عضوية مميزة',
    'Account created': 'تم إنشاء الحساب',
    'Reach your first payout': 'حقق أول سحب لك',
    'Password reset is coming soon. Contact support for help.': 'ستتوفر استعادة كلمة المرور قريبًا. تواصل مع الدعم للمساعدة.',
    'Two-factor authentication is coming soon.': 'سيتوفر التحقق بخطوتين قريبًا.',
  };
  const normalize = (text) => String(text).replace(/\s+/g, ' ').trim();
  const dictionary = new Map(Object.entries(words).map(([en, ar]) => [normalize(en).toLowerCase(), ar]));
  const reverse = new Map(Object.entries(words).map(([en, ar]) => [ar, en]));
  const textRecords = new WeakMap();
  const attributeRecords = new WeakMap();
  const ignored = 'script,style,code,pre,noscript,textarea,[translate="no"],[data-no-i18n],.language-switch,[data-user-name],[data-user-email],[data-user-first],[data-user-initial],[data-referral-code],[data-referral-link-text]';
  let language = 'en';
  try {
    const selected = new URLSearchParams(location.search).get('lang');
    const saved = localStorage.getItem(STORAGE_KEY);
    const preferred = navigator.language?.toLowerCase().startsWith('ar') ? 'ar' : 'en';
    language = ['ar', 'en'].includes(selected) ? selected : ['ar', 'en'].includes(saved) ? saved : preferred;
    if (['ar', 'en'].includes(selected)) localStorage.setItem(STORAGE_KEY, selected);
  } catch { /* Private browsing can block storage; the language button still works. */ }

  function t(value) {
    const text = String(value ?? '');
    if (language !== 'ar') return text;
    const key = normalize(text);
    const found = dictionary.get(key.toLowerCase());
    if (found) return text.replace(key === text ? /^.*$/s : /\S[\s\S]*\S|\S/, found);
    let match;
    if ((match = key.match(/^(.*?)\s+(\||—)\s+bein cash$/i))) return `${t(match[1])} ${match[2]} bein cash`;
    if ((match = key.match(/^bein cash\s+(\||—)\s+(.*)$/i))) return `bein cash ${match[1]} ${t(match[2])}`;
    if ((match = key.match(/^(\d+) days?$/i))) return `${match[1]} ${Number(match[1]) === 1 ? 'يوم' : 'أيام'}`;
    if ((match = key.match(/^(\d+) completed earnings?$/i))) return `${match[1]} مكافأة مكتملة`;
    if ((match = key.match(/^(\d+) (entries|entry)$/i))) return `${match[1]} معاملة`;
    if ((match = key.match(/^(\d+) active$/i))) return `${match[1]} مفعّل`;
    if ((match = key.match(/^(\d+) partners?$/i))) return `${match[1]} شريك`;
    if ((match = key.match(/^Reach (\$[\d.,]+)$/))) return `الوصول إلى ${match[1]}`;
    if ((match = key.match(/^Editing #(\d+)$/i))) return `تعديل #${match[1]}`;
    if ((match = key.match(/^(.*?) — min (\$[\d.,]+)$/i))) return `${t(match[1])} — الحد الأدنى ${match[2]}`;
    if ((match = key.match(/^The minimum payout is (\$[\d.,]+)(\.?)$/i))) return `الحد الأدنى للسحب هو ${match[1]}${match[2]}`;
    if ((match = key.match(/^You need (\$[\d.,]+) more (.*)$/i))) return `تحتاج إلى ${match[1]} إضافية لتتمكن من السحب.`;
    if ((match = key.match(/^(?:New )?Password must be at least (\d+) characters(\.?)$/i))) return `يجب ألا تقل كلمة المرور عن ${match[1]} أحرف${match[2]}`;
    if ((match = key.match(/^Ticket #(\d+) received\. We will reply to your account email\.$/))) return `تم استلام التذكرة #${match[1]}. سنرد على البريد الإلكتروني لحسابك.`;
    if ((match = key.match(/^You were invited with code (.+)\. Your friend earns 5% lifetime commission on your rewards\.$/))) return `تمت دعوتك بالكود ${match[1]}. يحصل صديقك على عمولة 5% من مكافآتك مدى الحياة.`;
    if ((match = key.match(/^Callback URL for (.+)$/))) return `رابط الإشعار الخاص بـ ${match[1]}`;
    if ((match = key.match(/^(Payout|Completion) #(\d+) (approved|marked as paid|rejected and refunded|rejected)$/))) return `${match[1] === 'Payout' ? 'السحب' : 'العرض'} #${match[2]}: ${t(match[3])}`;
    if ((match = key.match(/^Reason for rejecting payout #(\d+) \(optional\):$/))) return `سبب رفض السحب #${match[1]} (اختياري):`;
    if ((match = key.match(/^User #(\d+) is now (.+)$/))) return `العضو #${match[1]}: ${t(match[2])}`;
    if ((match = key.match(/^Ticket #(\d+) closed$/))) return `تم إغلاق التذكرة #${match[1]}`;
    if ((match = key.match(/^Next milestone: (.+) \((.+)\)\. You are (\d+)% of the way there\.$/))) return `الإنجاز التالي: ${t(match[1])} (${t(match[2])}). تقدّمك الحالي ${match[3]}%.`;
    if ((match = key.match(/^(.+) (enabled|disabled)$/i))) return `${match[2].toLowerCase() === 'enabled' ? 'تم تفعيل' : 'تم تعطيل'} ${match[1]}`;
    if ((match = key.match(/^(\d+) pts = \$1$/))) return `${match[1]} نقطة = $1`;
    if ((match = key.match(/^(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) \d{1,2}, \d{4}(?:,? \d{1,2}:\d{2} [AP]M)?$/))) {
      const date = new Date(key);
      if (!Number.isNaN(date.getTime())) return new Intl.DateTimeFormat('ar-EG', { year: 'numeric', month: 'short', day: 'numeric', ...(key.includes(':') ? { hour: 'numeric', minute: '2-digit' } : {}) }).format(date);
    }
    return text;
  }

  function protectContent() {
    // Account data, provider names, ticket contents, and destination details are never translated.
    document.querySelectorAll('#users-body tr td:nth-child(2), #users-body tr td:nth-child(3), #wd-body tr td:nth-child(2), #wd-body tr td:nth-child(4), #comp-body tr td:nth-child(2), #comp-body tr td:nth-child(3), #comp-body tr td:nth-child(4), #providers-body tr td:first-child, #withdrawal-methods-body tr td:first-child, #tickets-body .copy strong, #tickets-body .copy > small:first-of-type, .offer-copy > strong, .ref-link > span, #leader-body tr td:nth-child(2), .mono, .wall h3, #reward-leaders .metric-row b').forEach((node) => node.setAttribute('translate', 'no'));
    document.querySelectorAll('option:not([value])').forEach((option) => { option.value = option.textContent; });
  }

  function translateText(node) {
    if (!node.parentElement || node.parentElement.closest(ignored) || !node.nodeValue.trim()) return;
    let record = textRecords.get(node);
    if (!record || node.nodeValue !== record.rendered) record = { source: reverse.get(normalize(node.nodeValue)) || node.nodeValue, rendered: node.nodeValue };
    const statusLabels = { open: 'مفتوح', closed: 'مغلق', active: 'نشط', disabled: 'معطّل' };
    const status = node.parentElement.classList.contains('status') && statusLabels[normalize(record.source).toLowerCase()];
    const translated = language === 'ar' && status ? status : t(record.source);
    if (node.nodeValue !== translated) node.nodeValue = translated;
    record.rendered = translated;
    textRecords.set(node, record);
  }

  function scan() {
    if (!document.body) return;
    observer.disconnect();
    protectContent();
    for (const root of [document.body, document.querySelector('title')].filter(Boolean)) {
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      while (walker.nextNode()) translateText(walker.currentNode);
    }
    document.querySelectorAll('[placeholder],[title],[aria-label],img[alt]').forEach((node) => {
      if (node.closest(ignored)) return;
      const records = attributeRecords.get(node) || {};
      for (const attribute of ['placeholder', 'title', 'aria-label', 'alt']) {
        if (!node.hasAttribute(attribute)) continue;
        const current = node.getAttribute(attribute);
        let record = records[attribute];
        if (!record || current !== record.rendered) record = { source: current };
        const translated = t(record.source);
        if (translated !== current) node.setAttribute(attribute, translated);
        record.rendered = translated;
        records[attribute] = record;
      }
      attributeRecords.set(node, records);
    });
    observer.observe(document.documentElement, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['placeholder', 'title', 'aria-label', 'alt'] });
  }

  const observer = new MutationObserver(scan);

  function updateLanguage() {
    document.documentElement.lang = language;
    document.documentElement.dir = language === 'ar' ? 'rtl' : 'ltr';
    document.querySelectorAll('.language-switch').forEach((button) => {
      button.querySelector('span').textContent = language === 'ar' ? 'English' : 'العربية';
      button.lang = language === 'ar' ? 'en' : 'ar';
      button.setAttribute('aria-label', language === 'ar' ? 'Switch to English' : 'التبديل إلى العربية');
    });
    scan();
  }

  function setLanguage(next) {
    if (!['en', 'ar'].includes(next)) return;
    language = next;
    try { localStorage.setItem(STORAGE_KEY, next); } catch { /* Keep the current page usable without storage. */ }
    const currentUrl = new URL(location.href);
    if (currentUrl.searchParams.has('lang')) {
      currentUrl.searchParams.set('lang', next);
      history.replaceState(null, '', currentUrl);
    }
    updateLanguage();
    document.dispatchEvent(new CustomEvent('bc:languagechange', { detail: { language: next } }));
  }

  function original(element) {
    return [...element.childNodes].map((node) => node.nodeType === 3 ? textRecords.get(node)?.source || node.nodeValue : original(node)).join('');
  }

  function mount() {
    document.querySelectorAll('.brand').forEach((brand) => {
      const admin = brand.querySelector('small')?.textContent.trim();
      const image = document.createElement('img');
      image.src = new URL('bein-cash-logo.svg', base).href;
      image.alt = 'bein cash';
      image.className = 'site-logo';
      image.width = 116;
      image.height = 53;
      image.setAttribute('translate', 'no');
      brand.replaceChildren(image);
      if (admin) {
        const label = document.createElement('span');
        label.className = 'brand-context';
        label.textContent = admin;
        brand.appendChild(label);
      }
    });
    const hero = document.querySelector('main > .mark');
    if (hero) {
      hero.className = 'landing-brand';
      const image = document.createElement('img');
      image.src = new URL('bein-cash-logo.svg', base).href;
      image.alt = 'bein cash';
      image.className = 'site-logo';
      image.width = 290;
      image.height = 130;
      image.setAttribute('translate', 'no');
      hero.replaceChildren(image);
      hero.nextElementSibling?.classList.add('brand-heading');
    }
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'language-switch';
    button.setAttribute('translate', 'no');
    button.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c5 5 5 13 0 18-5-5-5-13 0-18Z"/></svg><span></span>';
    button.addEventListener('click', () => setLanguage(language === 'ar' ? 'en' : 'ar'));
    const actions = document.querySelector('.top-actions');
    if (actions) actions.prepend(button);
    else {
      const container = document.createElement('div');
      container.className = document.querySelector('.auth-card') ? 'auth-language' : 'site-language';
      container.appendChild(button);
      (document.querySelector('.auth-card') || document.body).prepend(container);
    }
    updateLanguage();
  }

  window.BC_I18N = { t, setLanguage, original, get language() { return language; }, locale: () => language === 'ar' ? 'ar-EG' : 'en-US' };
  window.addEventListener('storage', (event) => {
    if (event.key === STORAGE_KEY && ['ar', 'en'].includes(event.newValue)) { language = event.newValue; updateLanguage(); }
  });
  document.documentElement.lang = language;
  document.documentElement.dir = language === 'ar' ? 'rtl' : 'ltr';
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount, { once: true });
  else mount();
})();
