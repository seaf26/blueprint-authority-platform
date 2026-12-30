<?php

namespace App\Modules\Purchasing\Mail;

use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Mail\Mailable;
use Illuminate\Mail\Mailables\Content;
use Illuminate\Mail\Mailables\Envelope;
use Illuminate\Queue\SerializesModels;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Throwable;

/**
 * A purchase order to its supplier on the contractor's letterhead, in English and Arabic (spec 382): the order itself, a
 * changed one, or that it was cancelled or its rest is not needed. It never names another supplier, the project's
 * contract, the BOQ line or why the offer was chosen.
 */
final class PurchaseOrderMail extends Mailable implements ShouldQueue
{
    use Queueable, SerializesModels, SupplierLetter;

    /**
     * @param  'order'|'change'|'cancel'|'close'  $letter
     * @param  list<array{material:string,detail:?string,unit:string,quantity:string,unitPriceMinor:int,amountMinor:int}>  $lines
     * @param  array{materialsPercent:?string,deliveryPercent:?string,amountMinor:?int,totalMinor:?int}  $vat
     */
    public function __construct(
        public readonly string $versionId,
        public readonly string $letter,
        public readonly string $companyId,
        public readonly string $supplierName,
        public readonly string $number,
        public readonly int $version,
        public readonly string $date,
        public readonly array $lines,
        public readonly string $currency,
        public readonly int $deliveryMinor,
        public readonly int $totalMinor,
        public readonly array $vat,
        public readonly string $deliverBy,
        public readonly string $deliverTo,
        public readonly ?int $paymentDays,
        public readonly ?string $note,
        public readonly string $answersTo,
    ) {}

    public function envelope(): Envelope
    {
        [$en, $ar] = match ($this->letter) {
            'order' => ["Purchase order {$this->number}", "أمر شراء {$this->number}"],
            'change' => ["Changed purchase order {$this->number}, version {$this->version}", "أمر شراء معدّل {$this->number}، النسخة {$this->version}"],
            'cancel' => ["Cancelled: purchase order {$this->number}", "إلغاء أمر الشراء {$this->number}"],
            'close' => ["No more deliveries: purchase order {$this->number}", "إنهاء التوريد: أمر الشراء {$this->number}"],
        };

        return $this->letterEnvelope("{$en} / {$ar}", $this->answersTo);
    }

    public function content(): Content
    {
        $company = $this->letterhead();

        return $this->letterContent($this->part('en', $company['nameEn']).$this->part('ar', $company['nameAr']));
    }

    /** The queue gave up on this email: the page then says so on the order. */
    public function failed(Throwable $exception): void
    {
        DB::table('purchasing_order_versions')->where('id', $this->versionId)->update(['email_failed_at' => now()]);
    }

    private function part(string $language, string $company): string
    {
        $arabic = $language === 'ar';
        $by = '<b>'.e($company).'</b>';
        $number = '<span dir="ltr">'.e($this->number).'</span>';
        $address = '<a href="mailto:'.e($this->answersTo).'" dir="ltr">'.e($this->answersTo).'</a>';
        $whole = in_array($this->letter, ['order', 'change'], true);
        $title = ($arabic
            ? ['order' => 'أمر شراء', 'change' => 'أمر شراء معدّل', 'cancel' => 'إلغاء أمر الشراء', 'close' => 'إنهاء التوريد: أمر الشراء']
            : ['order' => 'Purchase order', 'change' => 'Changed purchase order', 'cancel' => 'Cancelled: purchase order', 'close' => 'No more deliveries: purchase order'])[$this->letter];
        $say = ($arabic ? [
            'order' => "تطلب شركة {$by} منكم توريد المواد التالية.",
            'change' => "عدّلت شركة {$by} أمر الشراء {$number}. هذه هي النسخة {$this->version}، وتحل محل النسخة السابقة.",
            'cancel' => "ألغت شركة {$by} أمر الشراء {$number}. يُرجى عدم توريد أي مواد بموجبه.",
            'close' => "لا تحتاج شركة {$by} إلى بقية المواد في أمر الشراء {$number}. يُرجى عدم توريد أي كميات أخرى بموجبه.",
        ] : [
            'order' => "{$by} orders the materials below from you.",
            'change' => "{$by} changed purchase order {$number}. This is version {$this->version} and it replaces the one before it.",
            'cancel' => "{$by} cancelled purchase order {$number}. Please do not deliver anything on it.",
            'close' => "{$by} does not need the rest of purchase order {$number}. Please do not deliver anything more on it.",
        ])[$this->letter];
        $note = $this->note === null ? '' : '<p style="border-'.($arabic ? 'right' : 'left').':3px solid #111;padding:0 10px">'.nl2br(e($this->note)).'</p>';

        return '<div lang="'.$language.'" dir="'.($arabic ? 'rtl' : 'ltr').'" style="margin-bottom:32px;text-align:'.($arabic ? 'right' : 'left').'">'
            ."<h2 style=\"font-size:18px\">{$title} {$number}</h2><p>".($arabic ? 'السادة '.e($this->supplierName).'،' : 'Dear '.e($this->supplierName).',')."</p><p>{$say}</p>"
            .($whole ? $this->order($arabic, $language) : '').$note
            .'<p>'.($arabic ? "للرد، أجيبوا على هذه الرسالة أو اكتبوا إلى {$address}." : "To answer, reply to this email or write to {$address}.").'</p></div>';
    }

    private function order(bool $arabic, string $language): string
    {
        $cell = 'border:1px solid #ccc;padding:8px;text-align:'.($arabic ? 'right' : 'left');
        $names = $arabic ? ['المادة', 'الكمية', 'الوحدة', 'سعر الوحدة', 'القيمة'] : ['Material', 'Quantity', 'Unit', 'Price of one unit', 'Amount'];
        $head = implode('', array_map(static fn (string $name): string => "<th style=\"{$cell};background:#f4f4f4\">{$name}</th>", $names));
        $rows = '';
        foreach ($this->lines as $line) {
            $rows .= "<tr><td style=\"{$cell}\">".e($line['material']).($line['detail'] === null ? '' : ' · '.e($line['detail']))."</td><td style=\"{$cell}\"><span dir=\"ltr\">".e(self::quantity($line['quantity']))
                ."</span></td><td style=\"{$cell}\">".e($line['unit'])."</td><td style=\"{$cell}\">{$this->money($line['unitPriceMinor'])}</td><td style=\"{$cell}\">{$this->money($line['amountMinor'])}</td></tr>";
        }
        $sums = [[$arabic ? 'النقل' : 'Delivery', $this->deliveryMinor === 0 ? ($arabic ? 'ضمن السعر' : 'Included') : $this->money($this->deliveryMinor)],
            [$arabic ? 'الإجمالي قبل الضريبة' : 'Total before tax', '<b>'.$this->money($this->totalMinor).'</b>']];
        if ($this->vat['amountMinor'] === null) {
            $sums[] = [$arabic ? 'ضريبة القيمة المضافة' : 'VAT', $arabic ? 'النسبة لم تُحدد بعد' : 'rate not set yet'];
        } else {
            $sums[] = [$this->vatName($arabic), $this->money($this->vat['amountMinor'])];
            $sums[] = [$arabic ? 'الإجمالي شامل الضريبة' : 'Total with VAT', '<b>'.$this->money((int) $this->vat['totalMinor']).'</b>'];
        }
        foreach ($sums as [$name, $value]) {
            $rows .= "<tr><td colspan=\"4\" style=\"{$cell}\">{$name}</td><td style=\"{$cell}\">{$value}</td></tr>";
        }
        $day = static fn (string $date): string => '<b>'.e(Carbon::parse($date)->locale($language)->translatedFormat('j F Y')).'</b>';
        $facts = [
            ($arabic ? 'تاريخ الأمر' : 'Order date').': '.$day($this->date),
            ($arabic ? 'التوريد للموقع بحلول' : 'Deliver to site by').': '.$day($this->deliverBy),
            ($arabic ? 'مكان التسليم' : 'Deliver to').': <b>'.e($this->deliverTo).'</b>',
        ];
        if ($this->paymentDays !== null) {
            $facts[] = ($arabic ? 'أيام السداد' : 'Days to pay').': <b>'.$this->paymentDays.'</b>';
        }

        return "<table style=\"border-collapse:collapse;width:100%\"><tr>{$head}</tr>{$rows}</table><p>".implode('<br>', $facts).'</p>';
    }

    /** One rate when both parts have the same, else what each rate is for. */
    private function vatName(bool $arabic): string
    {
        $name = $arabic ? 'ضريبة القيمة المضافة' : 'VAT';
        ['materialsPercent' => $materials, 'deliveryPercent' => $delivery] = $this->vat;
        $rate = static fn (?string $percent): string => '<span dir="ltr">'.e((string) $percent).'%</span>';
        if ($this->deliveryMinor === 0 || $materials === $delivery) {
            return "{$name} ({$rate($materials)})";
        }

        return $arabic ? "{$name} (المواد {$rate($materials)}، النقل {$rate($delivery)})" : "{$name} (materials {$rate($materials)}, delivery {$rate($delivery)})";
    }

    private function money(int $minor): string
    {
        return '<span dir="ltr">'.number_format(intdiv($minor, 100)).'.'.str_pad((string) ($minor % 100), 2, '0', STR_PAD_LEFT).' '.e($this->currency).'</span>';
    }
}
