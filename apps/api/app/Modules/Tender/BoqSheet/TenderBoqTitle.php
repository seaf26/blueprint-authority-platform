<?php

namespace App\Modules\Tender\BoqSheet;

use App\Models\User;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use Illuminate\Support\Facades\DB;

/**
 * Owner request 18 Dec 2026: contractors' "My tenders" cards show the issued BOQ's name, so a bidder knows which works a
 * tender is for. The name is the BOQ sheet title, else the issued BOQ file name without its extension. Readable by the
 * owner company of the tender and by a contractor company registered for it.
 */
final readonly class TenderBoqTitle
{
    public function __construct(private CurrentCustomerAuthority $authority) {}

    /** @return array{status:string,title?:?string,companies?:array<string,string>} */
    public function read(User $user, string $tenderId): array
    {
        $actor = $this->authority->customerAccountFor($user);
        $package = DB::table('tender_packages')->where('id', $tenderId)->first(['id', 'owner_company_id', 'state']);
        if ($actor === null || $package === null) {
            return ['status' => 'inaccessible'];
        }
        $registered = DB::table('tender_registrations')->where('tender_package_id', $tenderId)
            ->where('company_id', $actor->company_id)->where('state', 'registered')->exists();
        if ($package->owner_company_id !== $actor->company_id && ! ($registered && $package->state === 'published')) {
            return ['status' => 'inaccessible'];
        }

        // Owner request 19 Dec 2026: the owner's evaluation pages name the registered companies instead of an id.
        $companies = [];
        if ($package->owner_company_id === $actor->company_id) {
            $companies = DB::table('tender_registrations as registration')
                ->join('companies', 'companies.id', '=', 'registration.company_id')
                ->where('registration.tender_package_id', $tenderId)
                ->pluck('companies.label', 'registration.company_id')
                ->map(static fn ($label): string => (string) $label)->all();
        }

        return ['status' => 'ok', 'title' => $this->titleFor($tenderId), 'companies' => $companies];
    }

    /** The issued BOQ's name. Callers check who may read the tender first. */
    public function titleFor(string $tenderId): ?string
    {
        $file = DB::table('tender_package_file_versions as pin')
            ->join('controlled_file_versions as file', 'file.file_version_id', '=', 'pin.file_version_id')
            ->where('pin.tender_package_id', $tenderId)->where('pin.kind', 'boq')
            ->first(['pin.file_version_id', 'file.filename']);
        if ($file === null) {
            return null;
        }
        $sheetTitle = DB::table('tender_boq_sheets')->where('issued_file_version_id', $file->file_version_id)->value('title');
        $title = is_string($sheetTitle) && trim($sheetTitle) !== ''
            ? trim($sheetTitle)
            : trim((string) preg_replace('/\.[A-Za-z0-9]{1,5}$/', '', (string) $file->filename));

        return $title === '' ? null : $title;
    }
}
