<?php

namespace App\Modules\Tender\BoqSheet;

use App\Models\User;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\Projects\ProjectReadReferenceReader;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * Spec 358 part 1: the owner builds the BOQ sheet (مقايسة) of a project before publishing a tender. Only the person who
 * may publish tenders on the project (the owner procurement manager) reads or changes sheets; everyone else gets "not
 * found". "Issue" records the exact copy that the page turned into an Excel file and saved as the tender's BOQ.
 */
final readonly class TenderBoqSheets
{
    private const PUBLISHER_ROLE = 'owner-procurement-manager';

    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ProjectReadReferenceReader $projects,
    ) {}

    /** @return array{status:'ready',result:array<string,mixed>}|array{status:'inaccessible'} */
    public function list(User $user, string $projectId): array
    {
        $actor = $this->actor($user, $projectId);
        if ($actor === null) {
            return ['status' => 'inaccessible'];
        }
        $rows = DB::table('tender_boq_sheets')->where('project_id', $projectId)->whereNull('deleted_at')
            ->orderByDesc('updated_at')->limit(200)->get();
        $deleted = DB::table('tender_boq_sheets')->where('project_id', $projectId)->whereNotNull('deleted_at')
            ->orderByDesc('deleted_at')->limit(200)->get();

        return ['status' => 'ready', 'result' => [
            'sheets' => $rows->map(fn (object $row): array => $this->present($row, false))->all(),
            'deleted' => $deleted->map(fn (object $row): array => $this->present($row, false))->all(),
        ]];
    }

    /** @return array{status:'ready',result:array<string,mixed>}|array{status:'inaccessible'} */
    public function show(User $user, string $projectId, string $sheetId): array
    {
        $actor = $this->actor($user, $projectId);
        $row = $actor === null ? null : DB::table('tender_boq_sheets')->where('id', $sheetId)->where('project_id', $projectId)
            ->whereNull('deleted_at')->first();

        return $row === null ? ['status' => 'inaccessible'] : ['status' => 'ready', 'result' => ['sheet' => $this->present($row, true)]];
    }

    /** @return array{status:'saved',result:array<string,mixed>}|array{status:'inaccessible'|'invalid'|'conflict'} */
    public function save(User $user, string $projectId, ?string $sheetId, mixed $input, int $expectedVersion): array
    {
        $actor = $this->actor($user, $projectId);
        if ($actor === null) {
            return ['status' => 'inaccessible'];
        }
        $sheet = BoqSheetValues::normalize($input);
        if ($sheet === null) {
            return ['status' => 'invalid'];
        }

        return DB::transaction(function () use ($actor, $projectId, $sheetId, $sheet, $expectedVersion): array {
            $now = now();
            $values = [
                'title' => $sheet['title'], 'currency' => $sheet['currency'],
                'sections' => json_encode($sheet['sections'], JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE),
                'updated_by_account_id' => $actor['accountId'], 'updated_at' => $now,
            ];
            if ($sheetId === null) {
                if ($expectedVersion !== 0) {
                    return ['status' => 'conflict'];
                }
                $sheetId = (string) Str::uuid();
                DB::table('tender_boq_sheets')->insert($values + [
                    'id' => $sheetId, 'project_id' => $projectId, 'owner_company_id' => $actor['companyId'], 'record_version' => 1,
                    'created_by_account_id' => $actor['accountId'], 'created_at' => $now,
                ]);
            } else {
                $row = DB::table('tender_boq_sheets')->where('id', $sheetId)->where('project_id', $projectId)->whereNull('deleted_at')->lockForUpdate()->first();
                if ($row === null) {
                    return ['status' => 'inaccessible'];
                }
                if ((int) $row->record_version !== $expectedVersion) {
                    return ['status' => 'conflict'];
                }
                DB::table('tender_boq_sheets')->where('id', $sheetId)->update($values + ['record_version' => $expectedVersion + 1]);
            }
            $saved = DB::table('tender_boq_sheets')->where('id', $sheetId)->first();

            return ['status' => 'saved', 'result' => ['sheet' => $this->present($saved, true)]];
        });
    }

    /**
     * Record that the page saved this sheet, as it is now, as a BOQ file in Project Documents. The file must be the
     * current version of a BOQ document of this project, so the tender's BOQ file can be traced back to the sheet.
     *
     * @return array{status:'saved',result:array<string,mixed>}|array{status:'inaccessible'|'invalid'|'conflict'}
     */
    public function issue(User $user, string $projectId, string $sheetId, string $fileVersionId, int $expectedVersion): array
    {
        $actor = $this->actor($user, $projectId);
        if ($actor === null) {
            return ['status' => 'inaccessible'];
        }

        return DB::transaction(function () use ($projectId, $sheetId, $fileVersionId, $expectedVersion): array {
            $row = DB::table('tender_boq_sheets')->where('id', $sheetId)->where('project_id', $projectId)->whereNull('deleted_at')
                ->lockForUpdate()->first();
            if ($row === null) {
                return ['status' => 'inaccessible'];
            }
            if ((int) $row->record_version !== $expectedVersion) {
                return ['status' => 'conflict'];
            }
            $isCurrentBoqFile = DB::table('project_document_versions as versions')
                ->join('project_documents as documents', 'documents.id', '=', 'versions.project_document_id')
                ->where('versions.file_version_id', $fileVersionId)
                ->where('documents.project_id', $projectId)
                ->where('documents.document_kind', 'boq')
                ->whereColumn('versions.business_version', 'documents.current_version')
                ->exists();
            $usedByAnotherSheet = DB::table('tender_boq_sheets')->where('issued_file_version_id', $fileVersionId)->where('id', '!=', $sheetId)->exists();
            if (! $isCurrentBoqFile || $usedByAnotherSheet) {
                return ['status' => 'invalid'];
            }
            DB::table('tender_boq_sheets')->where('id', $sheetId)->update([
                'issued_file_version_id' => $fileVersionId, 'issued_sections' => $row->sections, 'issued_at' => now(),
                'record_version' => $expectedVersion + 1,
            ]);

            return ['status' => 'saved', 'result' => ['sheet' => $this->present(DB::table('tender_boq_sheets')->where('id', $sheetId)->first(), true)]];
        });
    }

    /**
     * Owner request 18 Dec 2026: delete only moves the sheet to "Recently deleted"; restore brings it back as it was.
     * A tender that already uses the sheet's BOQ file is not affected either way.
     *
     * @return array{status:'saved',result:array<string,mixed>}|array{status:'inaccessible'|'conflict'}
     */
    public function setDeleted(User $user, string $projectId, string $sheetId, int $expectedVersion, bool $deleted): array
    {
        $actor = $this->actor($user, $projectId);
        if ($actor === null) {
            return ['status' => 'inaccessible'];
        }

        return DB::transaction(function () use ($actor, $projectId, $sheetId, $expectedVersion, $deleted): array {
            $row = DB::table('tender_boq_sheets')->where('id', $sheetId)->where('project_id', $projectId)
                ->when($deleted, fn ($query) => $query->whereNull('deleted_at'), fn ($query) => $query->whereNotNull('deleted_at'))
                ->lockForUpdate()->first();
            if ($row === null) {
                return ['status' => 'inaccessible'];
            }
            if ((int) $row->record_version !== $expectedVersion) {
                return ['status' => 'conflict'];
            }
            DB::table('tender_boq_sheets')->where('id', $sheetId)->update([
                'deleted_at' => $deleted ? now() : null,
                'deleted_by_account_id' => $deleted ? $actor['accountId'] : null,
                'record_version' => $expectedVersion + 1,
            ]);

            return ['status' => 'saved', 'result' => ['sheet' => $this->present(DB::table('tender_boq_sheets')->where('id', $sheetId)->first(), false)]];
        });
    }

    /** @return array<string,mixed> */
    private function present(object $row, bool $withLines): array
    {
        $sections = json_decode((string) $row->sections, true, 512, JSON_THROW_ON_ERROR);
        $issuedSame = $row->issued_sections !== null
            && json_decode((string) $row->issued_sections, true, 512, JSON_THROW_ON_ERROR) === $sections;

        return [
            'id' => (string) $row->id,
            'title' => (string) $row->title,
            'currency' => (string) $row->currency,
            'recordVersion' => (int) $row->record_version,
            'updatedAt' => (string) $row->updated_at,
            'issuedFileVersionId' => $row->issued_file_version_id === null ? null : (string) $row->issued_file_version_id,
            'issuedAt' => $row->issued_at === null ? null : (string) $row->issued_at,
            'changedSinceIssued' => $row->issued_sections !== null && ! $issuedSame,
            'deletedAt' => $row->deleted_at === null ? null : (string) $row->deleted_at,
        ] + BoqSheetValues::summary($sections) + ($withLines ? ['sections' => $sections] : []);
    }

    /** @return array{accountId:string,companyId:string}|null */
    private function actor(User $user, string $projectId): ?array
    {
        $account = $this->authority->customerAccountFor($user);
        $project = $this->projects->find($projectId);
        if ($account === null || $project === null || $account->company_id !== $project->ownerCompanyId) {
            return null;
        }
        $role = $this->authority->roleForProjectAction(
            $user,
            'tender.publish',
            $projectId,
            AppointmentRequirement::None,
            [self::PUBLISHER_ROLE],
            phase: 'Tender',
        );

        return $role === self::PUBLISHER_ROLE ? ['accountId' => (string) $account->id, 'companyId' => (string) $account->company_id] : null;
    }
}
