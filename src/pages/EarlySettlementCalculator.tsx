import { useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import { Download, Calculator, RotateCcw, FileSpreadsheet } from 'lucide-react';

interface InstallmentRow {
  رقم_القسط: number;
  تاريخ_الاستحقاق: string;
  أصل_القسط: number;
  ربح_القسط: number;
  إجمالي_القسط: number;
  أصل_متبقي_بعد: number;
  ربح_متبقي_بعد: number;
  الحالة: 'مسدد' | 'متبقي';
}

interface Inputs {
  principal: number;
  totalProfit: number;
  installmentsCount: number;
  startDate: string;
  paidInstallments: number;
  waiverPct: number;
}

const EMPTY_INPUTS: Inputs = {
  principal: 100000,
  totalProfit: 10000,
  installmentsCount: 5,
  startDate: '',
  paidInstallments: 3,
  waiverPct: 50,
};

const fmt = (n: number) =>
  n.toLocaleString('ar-EG', { maximumFractionDigits: 2, minimumFractionDigits: 2 });

export default function EarlySettlementCalculator() {
  const [inputs, setInputs] = useState<Inputs>(EMPTY_INPUTS);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const schedule = useMemo<InstallmentRow[]>(() => {
    const { principal, totalProfit, installmentsCount, paidInstallments } = inputs;
    if (installmentsCount <= 0) return [];

    const principalPer = principal / installmentsCount;
    const profitPer = totalProfit / installmentsCount;
    const totalPer = principalPer + profitPer;

    let remainingPrincipal = principal;
    let remainingProfit = totalProfit;

    const rows: InstallmentRow[] = [];
    const baseDate = inputs.startDate ? new Date(inputs.startDate) : new Date();

    for (let i = 1; i <= installmentsCount; i++) {
      remainingPrincipal -= principalPer;
      remainingProfit -= profitPer;

      const due = new Date(baseDate);
      due.setMonth(due.getMonth() + i);

      rows.push({
        رقم_القسط: i,
        تاريخ_الاستحقاق: due.toLocaleDateString('ar-EG'),
        أصل_القسط: principalPer,
        ربح_القسط: profitPer,
        إجمالي_القسط: totalPer,
        أصل_متبقي_بعد: Math.max(remainingPrincipal, 0),
        ربح_متبقي_بعد: Math.max(remainingProfit, 0),
        الحالة: i <= paidInstallments ? 'مسدد' : 'متبقي',
      });
    }
    return rows;
  }, [inputs]);

  const results = useMemo(() => {
    const { principal, totalProfit, installmentsCount, paidInstallments, waiverPct } = inputs;
    if (installmentsCount <= 0 || paidInstallments >= installmentsCount) {
      return null;
    }

    const principalPer = principal / installmentsCount;
    const profitPer = totalProfit / installmentsCount;

    const remainingInstallments = installmentsCount - paidInstallments;
    const outstandingPrincipal = principalPer * remainingInstallments;
    const outstandingProfit = profitPer * remainingInstallments;
    const outstandingTotal = outstandingPrincipal + outstandingProfit;

    const waiver = (outstandingProfit * waiverPct) / 100;
    const settlementAmount = outstandingTotal - waiver;
    const profitRecognized = totalProfit - outstandingProfit;

    return {
      remainingInstallments,
      outstandingPrincipal,
      outstandingProfit,
      outstandingTotal,
      waiver,
      settlementAmount,
      profitRecognized,
    };
  }, [inputs]);

  const journalEntries = useMemo(() => {
    if (!results) return [];
    const { outstandingTotal, waiver, settlementAmount } = results;

    return [
      {
        account: 'حـ/ النقدية / البنك',
        debit: settlementAmount,
        credit: 0,
        note: 'مبلغ السداد المعجّل المستلم',
      },
      {
        account: 'حـ/ الإيرادات المؤجلة (الربح المتبقي)',
        debit: results.outstandingProfit - waiver,
        credit: 0,
        note: 'إلغاء الربح المؤجّل غير المكتسب',
      },
      {
        account: 'حـ/ العملاء (القسوط المتبقية)',
        debit: 0,
        credit: outstandingTotal,
        note: 'إقفال القسوط المتبقية',
      },
      {
        account: 'حـ/ إيراد المرابحة',
        debit: 0,
        credit: results.outstandingProfit - waiver,
        note: 'إثبات الربح المكتسب للفترة المنقضية',
      },
      ...(waiver > 0
        ? [
            {
              account: 'حـ/ إبراء / تنازل عن ربح',
              debit: 0,
              credit: waiver,
              note: 'الإبراء من الربح (تنازل المموّل)',
            },
          ]
        : []),
    ];
  }, [results]);

  const validate = (): boolean => {
    const e: Record<string, string> = {};
    if (inputs.principal <= 0) e.principal = 'أدخل مبلغ تمويل أكبر من صفر';
    if (inputs.totalProfit < 0) e.totalProfit = 'الربح لا يمكن أن يكون بالسالب';
    if (inputs.installmentsCount <= 0) e.installmentsCount = 'عدد الأقساط يجب أن يكون أكبر من صفر';
    if (inputs.paidInstallments < 0) e.paidInstallments = 'لا يمكن أن يكون بالسالب';
    if (inputs.paidInstallments >= inputs.installmentsCount)
      e.paidInstallments = 'يجب أن يكون عدد المسدد أقل من إجمالي الأقساط';
    if (inputs.waiverPct < 0 || inputs.waiverPct > 100)
      e.waiverPct = 'النسبة بين 0 و 100';
    setErrors(e);
    return Object.keys(e).length === 0;
  };

  const update = (key: keyof Inputs, value: string | number) => {
    const num = typeof value === 'string' ? parseFloat(value) || 0 : value;
    setInputs((prev) => ({ ...prev, [key]: num }));
    if (errors[key]) setErrors((prev) => ({ ...prev, [key]: '' }));
  };

  const reset = () => {
    setInputs(EMPTY_INPUTS);
    setErrors({});
  };

  const exportExcel = () => {
    if (!validate() || !results) return;

    const wb = XLSX.utils.book_new();

    // Sheet 1: بيانات العميل والنتائج
    const summaryData = [
      ['تقرير السداد المعجّل - تمويل مرابحة'],
      ['تاريخ التقرير', new Date().toLocaleDateString('ar-EG')],
      [],
      ['البيان', 'القيمة'],
      ['أصل التمويل', inputs.principal],
      ['إجمالي الربح', inputs.totalProfit],
      ['عدد الأقساط', inputs.installmentsCount],
      ['القساط المسددة', inputs.paidInstallments],
      ['القسوط المتبقية', results.remainingInstallments],
      ['الأصل المتبقي', results.outstandingPrincipal],
      ['الربح المتبقي', results.outstandingProfit],
      ['إجمالي الرصيد المتبقي', results.outstandingTotal],
      ['نسبة الإبراء %', inputs.waiverPct],
      ['مبلغ الإبراء', results.waiver],
      ['مبلغ السداد المعجّل', results.settlementAmount],
      ['الربح المكتسب حتى تاريخ السداد', results.profitRecognized],
    ];
    const ws1 = XLSX.utils.aoa_to_sheet(summaryData);
    ws1['!cols'] = [{ wch: 32 }, { wch: 18 }];
    XLSX.utils.book_append_sheet(wb, ws1, 'ملخص السداد');

    // Sheet 2: جدول الأقساط
    const scheduleSheet = schedule.map((r) => ({
      'رقم القسط': r.رقم_القسط,
      'تاريخ الاستحقاق': r.تاريخ_الاستحقاق,
      'أصل القسط': Math.round(r.أصل_القسط * 100) / 100,
      'ربح القسط': Math.round(r.ربح_القسط * 100) / 100,
      'إجمالي القسط': Math.round(r.إجمالي_القسط * 100) / 100,
      'الأصل المتبقي بعد': Math.round(r.أصل_متبقي_بعد * 100) / 100,
      'الربح المتبقي بعد': Math.round(r.ربح_متبقي_بعد * 100) / 100,
      'الحالة': r.الحالة,
    }));
    const ws2 = XLSX.utils.json_to_sheet(scheduleSheet);
    ws2['!cols'] = [
      { wch: 10 }, { wch: 16 }, { wch: 14 }, { wch: 14 },
      { wch: 14 }, { wch: 16 }, { wch: 16 }, { wch: 10 },
    ];
    XLSX.utils.book_append_sheet(wb, ws2, 'جدول الأقساط');

    // Sheet 3: القيود المحاسبية
    const journalSheet = journalEntries.map((j, idx) => ({
      'م': idx + 1,
      'الحساب': j.account,
      'مدين': Math.round(j.debit * 100) / 100,
      'دائن': Math.round(j.credit * 100) / 100,
      'البيان': j.note,
    }));
    const ws3 = XLSX.utils.json_to_sheet(journalSheet);
    ws3['!cols'] = [{ wch: 5 }, { wch: 34 }, { wch: 14 }, { wch: 14 }, { wch: 36 }];
    XLSX.utils.book_append_sheet(wb, ws3, 'القيود المحاسبية');

    XLSX.writeFile(wb, 'تقرير_السداد_المعجل.xlsx');
  };

  return (
    <div dir="rtl" className="min-h-screen bg-volt-black text-volt-white font-sans">
      {/* Header */}
      <header className="border-b border-volt-line bg-volt-charcoal/60 backdrop-blur-sm sticky top-0 z-20">
        <div className="volt-container flex items-center justify-between py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-volt-red shadow-lg shadow-volt-red/30">
              <Calculator className="h-5 w-5 text-white" />
            </div>
            <div>
              <h1 className="text-lg font-bold leading-tight">حاسبة السداد المعجّل</h1>
              <p className="text-xs text-volt-gray">تمويل مرابحة — تصدير Excel</p>
            </div>
          </div>
          <button
            onClick={reset}
            className="volt-btn-outline"
          >
            <RotateCcw className="h-4 w-4" />
            تصفير
          </button>
        </div>
      </header>

      <main className="volt-container py-8 space-y-8">
        {/* Inputs */}
        <section className="volt-card p-6 sm:p-8">
          <h2 className="text-base font-bold mb-6 flex items-center gap-2">
            <span className="h-5 w-1.5 rounded-full bg-volt-red" />
            بيانات التمويل
          </h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            <Field label="أصل التمويل (ج.م)" error={errors.principal}>
              <input
                type="number"
                className="volt-input"
                value={inputs.principal || ''}
                onChange={(e) => update('principal', e.target.value)}
                placeholder="100000"
              />
            </Field>

            <Field label="إجمالي الربح (ج.م)" error={errors.totalProfit}>
              <input
                type="number"
                className="volt-input"
                value={inputs.totalProfit || ''}
                onChange={(e) => update('totalProfit', e.target.value)}
                placeholder="10000"
              />
            </Field>

            <Field label="عدد الأقساط" error={errors.installmentsCount}>
              <input
                type="number"
                className="volt-input"
                value={inputs.installmentsCount || ''}
                onChange={(e) => update('installmentsCount', e.target.value)}
                placeholder="5"
              />
            </Field>

            <Field label="تاريخ أول قسط (اختياري)">
              <input
                type="date"
                className="volt-input"
                value={inputs.startDate}
                onChange={(e) => setInputs((p) => ({ ...p, startDate: e.target.value }))}
              />
            </Field>

            <Field label="عدد الأقساط المسددة" error={errors.paidInstallments}>
              <input
                type="number"
                className="volt-input"
                value={inputs.paidInstallments || ''}
                onChange={(e) => update('paidInstallments', e.target.value)}
                placeholder="3"
              />
            </Field>

            <Field label="نسبة الإبراء من الربح %%" error={errors.waiverPct}>
              <input
                type="number"
                className="volt-input"
                value={inputs.waiverPct || ''}
                onChange={(e) => update('waiverPct', e.target.value)}
                placeholder="50"
              />
            </Field>
          </div>
        </section>

        {results && (
          <>
            {/* Results */}
            <section className="grid grid-cols-1 lg:grid-cols-3 gap-4">
              <ResultCard
                label="الرصيد المتبقي"
                value={fmt(results.outstandingTotal)}
                sub={`${results.remainingInstallments} قسط متبقي`}
                accent="border-volt-line"
              />
              <ResultCard
                label="مبلغ الإبراء"
                value={fmt(results.waiver)}
                sub={`نسبة ${inputs.waiverPct}% من الربح المتبقي`}
                accent="border-volt-line"
              />
              <ResultCard
                label="مبلغ السداد المعجّل"
                value={fmt(results.settlementAmount)}
                sub="المبلغ المطلوب من العميل"
                accent="border-volt-red bg-volt-redSoft"
                highlight
              />
            </section>

            {/* Schedule */}
            <section className="volt-card overflow-hidden">
              <div className="flex items-center justify-between px-6 py-4 border-b border-volt-line">
                <h2 className="text-base font-bold flex items-center gap-2">
                  <span className="h-5 w-1.5 rounded-full bg-volt-red" />
                  جدول الأقساط
                </h2>
                <button
                  onClick={exportExcel}
                  className="volt-btn-primary"
                >
                  <FileSpreadsheet className="h-4 w-4" />
                  تصدير Excel
                </button>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="bg-volt-charcoal2 text-volt-gray text-right">
                      <th className="px-4 py-3 font-semibold">#</th>
                      <th className="px-4 py-3 font-semibold">تاريخ الاستحقاق</th>
                      <th className="px-4 py-3 font-semibold">أصل القسط</th>
                      <th className="px-4 py-3 font-semibold">ربح القسط</th>
                      <th className="px-4 py-3 font-semibold">إجمالي القسط</th>
                      <th className="px-4 py-3 font-semibold">الأصل المتبقي</th>
                      <th className="px-4 py-3 font-semibold">الربح المتبقي</th>
                      <th className="px-4 py-3 font-semibold">الحالة</th>
                    </tr>
                  </thead>
                  <tbody>
                    {schedule.map((row) => (
                      <tr
                        key={row.رقم_القسط}
                        className={`border-t border-volt-line transition-colors hover:bg-volt-charcoal2 ${
                          row.الحالة === 'متبقي' ? 'bg-volt-redSoft/40' : ''
                        }`}
                      >
                        <td className="px-4 py-3 font-semibold">{row.رقم_القسط}</td>
                        <td className="px-4 py-3 text-volt-gray">{row.تاريخ_الاستحقاق}</td>
                        <td className="px-4 py-3">{fmt(row.أصل_القسط)}</td>
                        <td className="px-4 py-3">{fmt(row.ربح_القسط)}</td>
                        <td className="px-4 py-3 font-bold">{fmt(row.إجمالي_القسط)}</td>
                        <td className="px-4 py-3 text-volt-gray">{fmt(row.أصل_متبقي_بعد)}</td>
                        <td className="px-4 py-3 text-volt-gray">{fmt(row.ربح_متبقي_بعد)}</td>
                        <td className="px-4 py-3">
                          <span
                            className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-bold ${
                              row.الحالة === 'مسدد'
                                ? 'bg-emerald-500/15 text-emerald-400'
                                : 'bg-volt-red/15 text-volt-red'
                            }`}
                          >
                            {row.الحالة}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            {/* Journal Entries */}
            <section className="volt-card overflow-hidden">
              <h2 className="text-base font-bold px-6 py-4 border-b border-volt-line flex items-center gap-2">
                <span className="h-5 w-1.5 rounded-full bg-volt-red" />
                القيود المحاسبية
              </h2>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="bg-volt-charcoal2 text-volt-gray text-right">
                      <th className="px-4 py-3 font-semibold w-10">م</th>
                      <th className="px-4 py-3 font-semibold">الحساب</th>
                      <th className="px-4 py-3 font-semibold">مدين</th>
                      <th className="px-4 py-3 font-semibold">دائن</th>
                      <th className="px-4 py-3 font-semibold">البيان</th>
                    </tr>
                  </thead>
                  <tbody>
                    {journalEntries.map((entry, i) => (
                      <tr
                        key={i}
                        className="border-t border-volt-line transition-colors hover:bg-volt-charcoal2"
                      >
                        <td className="px-4 py-3 text-volt-gray">{i + 1}</td>
                        <td className="px-4 py-3 font-semibold">{entry.account}</td>
                        <td className="px-4 py-3 text-emerald-400">
                          {entry.debit > 0 ? fmt(entry.debit) : '—'}
                        </td>
                        <td className="px-4 py-3 text-volt-red">
                          {entry.credit > 0 ? fmt(entry.credit) : '—'}
                        </td>
                        <td className="px-4 py-3 text-volt-gray text-xs">{entry.note}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="border-t-2 border-volt-line bg-volt-charcoal2 font-bold">
                      <td className="px-4 py-3" colSpan={2}>الإجمالي</td>
                      <td className="px-4 py-3 text-emerald-400">
                        {fmt(journalEntries.reduce((s, e) => s + e.debit, 0))}
                      </td>
                      <td className="px-4 py-3 text-volt-red">
                        {fmt(journalEntries.reduce((s, e) => s + e.credit, 0))}
                      </td>
                      <td className="px-4 py-3"></td>
                    </tr>
                  </tfoot>
                </table>
              </div>

              <div className="px-6 py-4 border-t border-volt-line">
                <button
                  onClick={exportExcel}
                  className="volt-btn-primary w-full sm:w-auto"
                >
                  <Download className="h-4 w-4" />
                  تحميل ملف Excel كامل
                </button>
              </div>
            </section>
          </>
        )}

        {!results && (
          <div className="volt-card p-12 text-center">
            <Calculator className="h-12 w-12 text-volt-gray/40 mx-auto mb-4" />
            <p className="text-volt-gray">
              أدخل بيانات التمويل بالأعلى لعرض النتائج وجدول الأقساط والقيود المحاسبية.
            </p>
          </div>
        )}
      </main>

      <footer className="border-t border-volt-line py-6 mt-8">
        <div className="volt-container text-center text-xs text-volt-gray">
          حاسبة السداد المعجّل — تمويل مرابحة | التصدير بصيغة Excel أصلي (.xlsx)
        </div>
      </footer>
    </div>
  );
}

function Field({
  label,
  error,
  children,
}: {
  label: string;
  error?: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <label className="block text-sm font-semibold mb-2 text-volt-gray">{label}</label>
      {children}
      {error && <p className="volt-error">{error}</p>}
    </div>
  );
}

function ResultCard({
  label,
  value,
  sub,
  accent,
  highlight,
}: {
  label: string;
  value: string;
  sub: string;
  accent: string;
  highlight?: boolean;
}) {
  return (
    <div className={`rounded-xl border p-5 transition-all ${accent}`}>
      <p className="text-xs font-semibold text-volt-gray mb-1">{label}</p>
      <p
        className={`text-2xl font-bold leading-tight ${
          highlight ? 'text-volt-red' : 'text-white'
        }`}
      >
        {value}
      </p>
      <p className="text-xs text-volt-gray mt-1">{sub}</p>
    </div>
  );
}
