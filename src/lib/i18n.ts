export type Lang = "en" | "ar";
export type L2 = [string, string];

const RAW = `
draft|Draft|مسودة
pending_approval|Pending approval|بانتظار الاعتماد
approved|Approved|معتمد
sent|Sent|مُرسل
accepted|Accepted|مقبول
rejected|Rejected|مرفوض
expired|Expired|منتهي
converted|Converted|محوّل
confirmed|Confirmed|مؤكد
completed|Completed|مكتمل
cancelled|Cancelled|ملغي
issued|Issued|صادرة
partial|Partially paid|مدفوعة جزئياً
paid|Paid|مدفوعة
void|Void|ملغاة
overdue|Overdue|متأخرة
posted|Posted|مرحّل
active|Active|نشط
inactive|Inactive|غير نشط
individual|Individual|فرد
company|Company|شركة
institution|Institution|مؤسسة
new|New|جديد
contacted|Contacted|تم التواصل
qualified|Qualified|مؤهل
proposal|Proposal|عرض مقدم
negotiation|Negotiation|تفاوض
won|Won|مكتسب
lost|Lost|مفقود
call|Call|مكالمة
meeting|Meeting|اجتماع
email|Email|بريد إلكتروني
whatsapp|WhatsApp|واتساب
sms|SMS|رسالة نصية
visit|Visit|زيارة
other|Other|أخرى
complaint|Complaint|شكوى
support|Support|دعم فني
after_sales|After-sales|خدمة ما بعد البيع
low|Low|منخفضة
medium|Medium|متوسطة
high|High|عالية
urgent|Urgent|عاجلة
critical|Critical|حرجة
info|Info|معلومة
warning|Warning|تحذير
open|Open|مفتوح
in_progress|In progress|قيد التنفيذ
resolved|Resolved|تم الحل
closed|Closed|مغلق
residential|Residential|سكني
commercial|Commercial|تجاري
industrial|Industrial|صناعي
agricultural|Agricultural|زراعي
solar_plant|Solar power plant|محطة شمسية
planning|Planning|تخطيط
design|Design|تصميم
procurement|Procurement|مشتريات
installation|Installation|تركيب
testing|Testing & commissioning|اختبار وتشغيل
delivered|Delivered|تم التسليم
on_hold|On hold|معلق
on_grid|On-grid|مرتبط بالشبكة
off_grid|Off-grid|منفصل عن الشبكة
hybrid|Hybrid|هجين
todo|To do|للتنفيذ
blocked|Blocked|معطل
done|Done|منجز
survey|Site survey|معاينة موقع
handover|Handover|تسليم
panel|Solar panel|لوح شمسي
inverter|Inverter|إنفرتر
battery|Battery|بطارية
controller|Charge controller|وحدة تحكم
cable|Cable|كابل
structure|Mounting structure|هيكل معدني
protection|Protection / breaker|قواطع وحمايات
accessory|Accessory|إكسسوار
spare|Spare part|قطعة غيار
service|Service|خدمة
receipt|Receipt|استلام
issue|Issue|صرف
transfer_in|Transfer in|تحويل وارد
transfer_out|Transfer out|تحويل صادر
adjustment|Adjustment|تسوية
return|Return|مرتجع
in_stock|In stock|في المخزون
sold|Sold|مباع
installed|Installed|مركّب
returned|Returned|مرتجع
defective|Defective|معيب
asset|Asset|أصول
liability|Liability|خصوم
equity|Equity|حقوق ملكية
revenue|Revenue|إيرادات
expense|Expense|مصروفات
cash|Cash|صندوق
bank|Bank|بنك
bank_transfer|Bank transfer|تحويل بنكي
cheque|Cheque|شيك
card|Card|بطاقة
in|Receipt (in)|قبض
out|Payment (out)|صرف
ordered|Ordered|تم الطلب
received|Received|تم الاستلام
selected|Selected|مختار
shipped|Shipped|تم الشحن
in_transit|In transit|في الطريق
customs|Customs|جمارك
goods|Goods|بضائع
sale|Sale|بيع
maintenance|Maintenance|صيانة
employment|Employment|توظيف
supplier|Supplier|مورد
terminated|Terminated|منتهي الخدمة
full_time|Full-time|دوام كامل
part_time|Part-time|دوام جزئي
contractor|Contractor|متعاقد
on_leave|On leave|في إجازة
present|Present|حاضر
late|Late|متأخر
absent|Absent|غائب
leave|On leave|إجازة
holiday|Holiday|عطلة
annual|Annual|سنوية
sick|Sick|مرضية
unpaid|Unpaid|بدون راتب
emergency|Emergency|طارئة
bonus|Bonus|مكافأة
deduction|Deduction|خصم
advance|Advance|سلفة
pending|Pending|معلق
applied|Applied|مطبّق
training|Training|دورة تدريبية
certificate|Certificate|شهادة
inspection|Inspection|فحص
scheduled|Scheduled|مجدول
assigned|Assigned|مسند
corrective|Corrective|تصحيحية
preventive|Preventive|وقائية
product|Product|منتج
workmanship|Workmanship|تركيب وتنفيذ
performance|Performance|أداء
contract|Contract|عقد
quotation|Quotation|عرض سعر
invoice|Invoice|فاتورة
drawing|Engineering drawing|مخطط هندسي
report|Report|تقرير
warranty|Warranty|شهادة ضمان
photo|Photo|صورة
customer|Customer|عميل
all|All users|الجميع
restricted|Restricted|مقيّد
cancel|Cancel|إلغاء
quote|Quote|عرض سعر
order|Sales order|طلب بيع
website|Website|الموقع الإلكتروني
referral|Referral|ترشيح
exhibition|Exhibition|معرض
social|Social media|وسائل التواصل
walk_in|Walk-in|زيارة مباشرة
pcs|pcs|قطعة
m|m|متر
set|set|طقم
kg|kg|كجم
box|box|صندوق
roll|roll|لفة
queued|Queued|في الانتظار
failed|Failed|فشل
low_stock|Low stock|مخزون منخفض
purchase_order|Purchase order|أمر شراء
purchase_request|Purchase request|طلب شراء
leave_request|Leave request|طلب إجازة
payroll_run|Payroll|مسير رواتب
commission|Commission|عمولة
create|Create|إنشاء
update|Update|تعديل
delete|Delete|حذف
login|Login|دخول
export|Export|تصدير
technician|Technician|فني
solar_engineer|Solar engineer|مهندس طاقة شمسية
supervisor|Supervisor|مشرف
electrician|Electrician|كهربائي
super_admin|Super Admin|مدير النظام
owner|Company Owner|مالك الشركة
general_manager|General Manager|المدير العام
finance_manager|Finance Manager|المدير المالي
accountant|Accountant|محاسب
sales_manager|Sales Manager|مدير المبيعات
sales_rep|Sales Representative|مندوب مبيعات
project_manager|Project Manager|مدير مشاريع
warehouse_manager|Warehouse Manager|مدير المستودعات
procurement_officer|Procurement Officer|مسؤول مشتريات
hr_manager|HR Manager|مدير الموارد البشرية
customer_support|Customer Support|خدمة العملاء
`;
export const W: Record<string, L2> = {};
for (const line of RAW.trim().split("\n")) {
  const [k, en, ar] = line.split("|");
  W[k] = [en, ar];
}
export const humanize = (v: string) => v.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());
export const wl = (v: unknown, lang: Lang) => {
  if (v == null || v === "") return "";
  const s = String(v);
  return W[s] ? W[s][lang === "ar" ? 1 : 0] : humanize(s);
};
export const pick = (l: L2, lang: Lang) => l[lang === "ar" ? 1 : 0];
