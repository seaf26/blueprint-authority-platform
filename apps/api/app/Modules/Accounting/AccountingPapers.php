<?php

namespace App\Modules\Accounting;

use App\Models\User;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;

/** Who may add or open the paper of a bill, a payment or a petty cash receipt (spec 370). */
final readonly class AccountingPapers
{
    public function __construct(private AccountingDesk $desk, private AccountingFiles $files, private AccountingBills $bills, private PettyCash $petty) {}

    /** @return array<string,mixed> */
    public function add(User $user, string $kind, string $ownerId, UploadedFile $file): array
    {
        return $this->desk->command($user, function (AccountingViewer $viewer) use ($kind, $ownerId, $file): array {
            if (! $this->sees($viewer, $kind, $ownerId)) {
                return ['status' => 'inaccessible'];
            }
            if ($kind === 'petty') {
                $move = DB::table('accounting_petty_moves')->where('id', $ownerId)->first();
                $allowed = $move->entered_by_account_id === $viewer->accountId;
                $open = $move->kind === 'receipt' && $move->state === 'waiting';
            } elseif ($kind === 'bill') {
                $allowed = $viewer->isAccountant;
                $open = in_array(DB::table('accounting_bills')->where('id', $ownerId)->value('state'), ['draft', 'sent-back'], true);
            } else {
                $allowed = $viewer->isAccountant;
                $open = DB::table('accounting_bill_payments')->where('id', $ownerId)->whereNull('cancelled_at')->exists();
            }
            if (! $allowed) {
                return ['status' => 'denied'];
            }

            return $open ? $this->files->add($viewer, $kind, $ownerId, $file) : ['status' => 'wrongState'];
        });
    }

    /** @return array<string,mixed> */
    public function open(User $user, string $fileId): array
    {
        $viewer = $this->desk->viewer($user);
        $file = $viewer === null ? null : DB::table('accounting_files')->where('id', $fileId)->where('company_id', $viewer->companyId)->first();

        return $viewer !== null && $file !== null && $this->sees($viewer, $file->owner_kind, (string) $file->owner_id) ? $this->files->open($file) : ['status' => 'inaccessible'];
    }

    private function sees(AccountingViewer $viewer, string $kind, string $ownerId): bool
    {
        if ($kind === 'petty') {
            $floatId = DB::table('accounting_petty_moves')->where('id', $ownerId)->where('company_id', $viewer->companyId)->value('float_id');

            return $floatId !== null && $this->petty->float($viewer, (string) $floatId) !== null;
        }
        $billId = $kind === 'bill' ? $ownerId : DB::table('accounting_bill_payments')->where('id', $ownerId)->where('company_id', $viewer->companyId)->value('bill_id');

        return $billId !== null && $this->bills->find($viewer, (string) $billId) !== null;
    }
}
