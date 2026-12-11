<?php

namespace App\Modules\Site\Services;

use App\Models\User;
use App\Modules\Contracts\DTOs\SiteContractSnapshot;
use App\Modules\Contracts\Repositories\Contracts\SiteContractSourceReader;
use App\Modules\ControlledEvidence\DTOs\ScopedFileUpload;
use App\Modules\ControlledEvidence\Repositories\Contracts\FileVersionRepository;
use App\Modules\ControlledEvidence\Repositories\Contracts\PrivateEvidenceDeliveryRepository;
use App\Modules\ControlledEvidence\Services\PrivateEvidenceObjectStore;
use App\Modules\ControlledEvidence\Services\PrivateEvidenceStreamCompletion;
use App\Modules\ControlledEvidence\Services\UploadScopedEvidenceFileVersion;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\DTOs\ScopedAccessRequest;
use App\Modules\IdentityAccess\Policies\ScopedAccessPolicy;
use App\Modules\IdentityAccess\Repositories\Contracts\ScopedAccessGrantRepository;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use stdClass;

/**
 * Staff tasks on a contract's site (owner decision 11 Dec 2026).
 *  - give, change the due date, cancel or reopen: the site manager of a side — the consultant's resident engineer or
 *    the contractor's site manager — and only to site staff of their own company on this contract;
 *  - the person given the task sees it and marks it done with a short note; files can go with the task (manager) and
 *    with the result (the person given it);
 *  - every manager of that company on the contract sees all its tasks; staff see only their own; the other company and
 *    the owner see none. Nothing else in the system reads the tasks.
 */
final readonly class ContractStaffTasks
{
    /** Who gives tasks, per side. */
    private const MANAGER_ROLES = [
        'contractor' => ['contractor-site-manager'],
        'consultant' => ['execution-resident-engineer'],
    ];

    /** Who may be given a task, per side (a manager may also give one to another manager of the same company). */
    private const STAFF_ROLES = [
        'contractor' => ['contractor-site-manager', 'contractor-site-engineer', 'contractor-document-controller'],
        'consultant' => ['execution-resident-engineer', 'execution-site-engineer', 'execution-scheduler', 'execution-document-controller', 'execution-quantity-surveyor', 'consultant-document-controller'],
    ];

    public const FILE_MEDIA_TYPES = [
        'application/pdf', 'image/jpeg', 'image/png', 'image/webp',
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'application/msword', 'application/vnd.ms-excel', 'text/plain', 'text/csv',
    ];

    public const MAX_FILES_PER_KIND = 5;

    private const OWNER_RECORD_TYPE = 'staff-task';

    public function __construct(
        private SiteForms $forms,
        private ScopedAccessPolicy $access,
        private ScopedAccessGrantRepository $grants,
        private SiteContractSourceReader $contracts,
        private UploadScopedEvidenceFileVersion $uploads,
        private FileVersionRepository $versions,
        private PrivateEvidenceDeliveryRepository $privateFiles,
        private PrivateEvidenceObjectStore $objects,
    ) {}

    /** @return array{status:string,result?:array<string,mixed>} */
    public function overview(User $user, string $contractId): array
    {
        [$account, $contract, $side] = $this->who($user, $contractId, false);
        if ($side === null) {
            return ['status' => 'inaccessible'];
        }

        return ['status' => 'ready', 'result' => $this->present($contract, $account, $side)];
    }

    /**
     * @param  array<string,mixed>  $input
     * @return array{status:string,result?:array<string,mixed>}
     */
    public function give(User $user, string $contractId, array $input): array
    {
        return DB::transaction(function () use ($user, $contractId, $input): array {
            [$account, $contract, $side] = $this->who($user, $contractId, true);
            if ($side === null) {
                return ['status' => 'inaccessible'];
            }
            if (! $this->isManager($account, $contract, $side)) {
                return ['status' => 'denied'];
            }
            $values = $this->taskValues($input);
            $assignee = $input['assigneeAccountId'] ?? null;
            if ($values === null || ! is_string($assignee) || ! array_key_exists($assignee, $this->staff($contract, $account->company_id, $side))) {
                return ['status' => 'invalid'];
            }
            $number = (int) DB::table('contract_staff_tasks')->where('contract_id', $contract->id)
                ->where('company_id', $account->company_id)->lockForUpdate()->max('task_number') + 1;
            $id = (string) Str::uuid();
            $now = now();
            DB::table('contract_staff_tasks')->insert($values + [
                'id' => $id, 'project_id' => $contract->projectId, 'contract_id' => $contract->id, 'company_id' => $account->company_id,
                'task_number' => $number, 'assigned_to_customer_account_id' => $assignee,
                'assigned_by_customer_account_id' => $account->id, 'status' => 'open', 'record_version' => 1,
                'created_at' => $now, 'updated_at' => $now,
            ]);
            $this->event($id, $contract->id, 'given', ['to' => $assignee] + $values, $account->id, $now);

            return ['status' => 'created', 'result' => ['taskId' => $id] + $this->present($contract, $account, $side)];
        });
    }

    /**
     * done (the person given it) · reopen (a manager, or the person given it) · cancel (a manager) · due (a manager).
     *
     * @param  array<string,mixed>  $input
     * @return array{status:string,result?:array<string,mixed>}
     */
    public function change(User $user, string $contractId, string $taskId, array $input): array
    {
        return DB::transaction(function () use ($user, $contractId, $taskId, $input): array {
            [$account, $contract, $side] = $this->who($user, $contractId, true);
            if ($side === null) {
                return ['status' => 'inaccessible'];
            }
            $row = DB::table('contract_staff_tasks')->where('id', $taskId)->lockForUpdate()->first();
            $manager = $this->isManager($account, $contract, $side);
            if ($row === null || $row->contract_id !== $contract->id || $row->company_id !== $account->company_id
                || (! $manager && $row->assigned_to_customer_account_id !== $account->id)) {
                return ['status' => 'inaccessible'];
            }
            $action = $input['action'] ?? null;
            $version = $input['recordVersion'] ?? null;
            if (! is_int($version) || $version < 1) {
                return ['status' => 'invalid'];
            }
            $mine = $row->assigned_to_customer_account_id === $account->id;
            $allowed = match ($action) {
                'done' => $mine && $row->status === 'open',
                'reopen' => ($manager || $mine) && in_array($row->status, ['done', 'cancelled'], true) && ($manager || $row->status === 'done'),
                'cancel' => $manager && $row->status === 'open',
                'due' => $manager && $row->status === 'open',
                default => null,
            };
            if ($allowed === null) {
                return ['status' => 'invalid'];
            }
            if (! $allowed) {
                return ['status' => 'denied'];
            }
            if ((int) $row->record_version !== $version) {
                return ['status' => 'conflict'];
            }
            $note = $input['note'] ?? null;
            if ($note !== null && (! is_string($note) || mb_strlen(trim($note)) > 2000)) {
                return ['status' => 'invalid'];
            }
            $note = is_string($note) && trim($note) !== '' ? trim($note) : null;
            $now = now();
            $update = match ($action) {
                'done' => ['status' => 'done', 'done_note' => $note, 'done_at' => $now],
                'reopen' => ['status' => 'open', 'done_at' => null],
                'cancel' => ['status' => 'cancelled'],
                default => null,
            };
            if ($action === 'due') {
                $due = $input['dueDate'] ?? null;
                if ($due !== null && (! is_string($due) || ! $this->isDate($due))) {
                    return ['status' => 'invalid'];
                }
                $update = ['due_date' => $due];
            }
            DB::table('contract_staff_tasks')->where('id', $row->id)->update($update + ['record_version' => $version + 1, 'updated_at' => $now]);
            $this->event($row->id, $contract->id, (string) $action, array_filter(['note' => $note, 'dueDate' => $update['due_date'] ?? null]), $account->id, $now);

            return ['status' => 'saved', 'result' => $this->present($contract, $account, $side)];
        });
    }

    /** @return array{status:string,result?:array<string,mixed>} */
    public function attach(User $user, string $contractId, string $taskId, string $commandId, UploadedFile $file): array
    {
        if (! in_array($file->getMimeType(), self::FILE_MEDIA_TYPES, true)) {
            return ['status' => 'invalid'];
        }
        $source = $this->attachSource($user, $contractId, $taskId);
        if ($source === null) {
            return ['status' => 'inaccessible'];
        }
        if (DB::table('contract_staff_task_files')->where('task_id', $taskId)->where('kind', $source['kind'])->count() >= self::MAX_FILES_PER_KIND) {
            return ['status' => 'limit-reached'];
        }
        $upload = $this->uploads->handle(new ScopedFileUpload(
            file: $file,
            commandId: $commandId,
            uploaderActorId: $source['accountId'],
            uploaderCompanyId: $source['companyId'],
            projectId: $source['projectId'],
            owningRecordType: self::OWNER_RECORD_TYPE,
            owningRecordId: $taskId,
            businessVersion: 1,
            stillAuthorized: fn (bool $isReplay): bool => $isReplay || $this->attachSource($user, $contractId, $taskId) !== null,
            scopeCompanyId: $source['companyId'],
            evidenceKind: 'staff-task-'.$source['kind'],
            onCreated: function (mixed $metadata) use ($taskId, $source, $contractId): void {
                // Same lock as a status change, so history entries of one task never race.
                DB::table('contract_staff_tasks')->where('id', $taskId)->lockForUpdate()->first();
                $now = now();
                DB::table('contract_staff_task_files')->insert([
                    'id' => (string) Str::uuid(), 'task_id' => $taskId, 'file_version_id' => $metadata->id, 'kind' => $source['kind'],
                    'filename' => mb_substr((string) $metadata->filename, 0, 255), 'by_customer_account_id' => $source['accountId'], 'added_at' => $now,
                ]);
                $this->event($taskId, $contractId, 'file', ['kind' => $source['kind'], 'filename' => (string) $metadata->filename], $source['accountId'], $now);
            },
            commandContext: ['contractId' => $contractId, 'taskId' => $taskId],
            scopeContractId: $contractId,
        ));

        return match ($upload->status) {
            'created' => ['status' => 'created', 'result' => ['fileVersionId' => $upload->record['file_version_id'] ?? null]],
            'replayed' => ['status' => 'saved', 'result' => ['fileVersionId' => $upload->record['file_version_id'] ?? null]],
            'retry-conflict' => ['status' => 'conflict'],
            default => ['status' => 'denied'],
        };
    }

    /** @return array{status:string,mediaType?:string,filename?:string,stream?:resource,bytes?:int} */
    public function open(User $user, string $contractId, string $taskId, string $fileVersionId): array
    {
        [$account, $contract, $side] = $this->who($user, $contractId, false);
        if ($side === null) {
            return ['status' => 'inaccessible'];
        }
        $row = $this->visibleTask($account, $contract, $side, $taskId);
        $file = $row === null ? null : DB::table('contract_staff_task_files')->where('task_id', $taskId)->where('file_version_id', $fileVersionId)->first();
        if ($row === null || $file === null || $this->versions->findOriginalVersionForOwner(
            $fileVersionId, $contract->projectId, (string) $row->company_id, self::OWNER_RECORD_TYPE, $taskId, 1, $contract->id,
        ) === null) {
            return ['status' => 'inaccessible'];
        }
        $metadata = $this->privateFiles->findOriginal($fileVersionId, $contract->projectId);
        if ($metadata === null) {
            return ['status' => 'inaccessible'];
        }
        $stream = $this->objects->open($metadata['object_version_id'], $metadata['checksum_sha256']);
        if (! is_resource($stream)) {
            return ['status' => 'unavailable'];
        }
        $bytes = PrivateEvidenceStreamCompletion::expectedBytes($stream);
        if ($bytes === null) {
            fclose($stream);

            return ['status' => 'unavailable'];
        }

        return ['status' => 'ready', 'mediaType' => (string) $metadata['media_type'], 'filename' => (string) $file->filename, 'stream' => $stream, 'bytes' => $bytes];
    }

    /**
     * The person, the contract and their side ("contractor" or "consultant"); side is null when they are not site staff
     * of either side on this contract with the Site open.
     *
     * @return array{0:?object,1:?SiteContractSnapshot,2:?string}
     */
    private function who(User $user, string $contractId, bool $forUpdate): array
    {
        [$account, $contract] = $this->forms->context($user, $contractId, $forUpdate);
        if ($account === null || $contract === null) {
            return [$account, $contract, null];
        }
        foreach (['contractor', 'consultant'] as $side) {
            if ($this->holds($account, $contract, $side, self::STAFF_ROLES[$side])) {
                return [$account, $contract, $side];
            }
        }

        return [$account, $contract, null];
    }

    /** @param list<string> $roles */
    private function holds(object $account, SiteContractSnapshot $contract, string $side, array $roles): bool
    {
        $scope = ScopedGrantScope::contract($contract->projectId, $contract->id);
        if ($side === 'contractor') {
            return $account->company_id === $contract->awardedCompanyId && $this->access->allows(new ScopedAccessRequest(
                $account->id, 'contract.read', $scope, AppointmentRequirement::None, now(), $roles, phase: 'Execution',
            ));
        }

        return $account->company_id !== $contract->ownerCompanyId && $account->company_id !== $contract->awardedCompanyId
            && $this->contracts->activeExecutionAppointmentId($account->company_id, $contract->projectId, $contract->id, now()) !== null
            && $this->access->allows(new ScopedAccessRequest(
                $account->id, 'contract.read', $scope, AppointmentRequirement::Execution, now(), $roles, phase: 'Execution',
            ));
    }

    private function isManager(object $account, SiteContractSnapshot $contract, string $side): bool
    {
        return $this->holds($account, $contract, $side, self::MANAGER_ROLES[$side]);
    }

    /** @return array<string,string> account id => name, of the company's site staff on this contract */
    private function staff(SiteContractSnapshot $contract, string $companyId, string $side): array
    {
        $ids = $this->grants->activeCandidateCustomerAccountIdsForContractAction(
            $companyId, $contract->projectId, $contract->id, 'contract.read', self::STAFF_ROLES[$side], now(),
        );

        return $this->names($ids);
    }

    private function visibleTask(object $account, SiteContractSnapshot $contract, string $side, string $taskId): ?stdClass
    {
        $row = DB::table('contract_staff_tasks')->where('id', $taskId)->first();
        if ($row === null || $row->contract_id !== $contract->id || $row->company_id !== $account->company_id) {
            return null;
        }

        return $row->assigned_to_customer_account_id === $account->id || $this->isManager($account, $contract, $side) ? $row : null;
    }

    /** @return array{accountId:string,companyId:string,projectId:string,kind:string}|null */
    private function attachSource(User $user, string $contractId, string $taskId): ?array
    {
        [$account, $contract, $side] = $this->who($user, $contractId, false);
        if ($side === null) {
            return null;
        }
        $row = $this->visibleTask($account, $contract, $side, $taskId);
        if ($row === null || $row->status !== 'open') {
            return null;
        }
        // The person given the task sends files with the result; a manager adds files to the task itself.
        $kind = $row->assigned_to_customer_account_id === $account->id ? 'result' : 'brief';

        return ['accountId' => $account->id, 'companyId' => $account->company_id, 'projectId' => $contract->projectId, 'kind' => $kind];
    }

    /**
     * @param  array<string,mixed>  $input
     * @return array<string,mixed>|null
     */
    private function taskValues(array $input): ?array
    {
        $title = $input['title'] ?? null;
        $notes = $input['notes'] ?? null;
        $due = $input['dueDate'] ?? null;
        $link = $input['link'] ?? null;
        if (! is_string($title) || trim($title) === '' || mb_strlen(trim($title)) > 200
            || ($notes !== null && (! is_string($notes) || mb_strlen($notes) > 4000))
            || ($due !== null && (! is_string($due) || ! $this->isDate($due)))
            || ($link !== null && ! is_array($link))) {
            return null;
        }
        $linkLabel = null;
        $linkHref = null;
        if (is_array($link)) {
            $linkLabel = $link['label'] ?? null;
            $linkHref = $link['href'] ?? null;
            // Only a page inside the app: a task never sends someone to another site.
            if (! is_string($linkLabel) || trim($linkLabel) === '' || mb_strlen($linkLabel) > 200
                || ! is_string($linkHref) || mb_strlen($linkHref) > 500 || ! str_starts_with($linkHref, '/dashboard/')
                || str_contains($linkHref, '//') || str_contains($linkHref, '\\') || preg_match('/[\x00-\x20]/', $linkHref) === 1) {
                return null;
            }
            $linkLabel = trim($linkLabel);
        }

        return [
            'title' => trim($title),
            'notes' => is_string($notes) && trim($notes) !== '' ? trim($notes) : null,
            'due_date' => $due,
            'link_label' => $linkLabel,
            'link_href' => $linkHref,
        ];
    }

    private function isDate(string $value): bool
    {
        if (preg_match('/^\d{4}-\d{2}-\d{2}$/', $value) !== 1) {
            return false;
        }
        [$year, $month, $day] = array_map('intval', explode('-', $value));

        return checkdate($month, $day, $year);
    }

    /** @return array<string,mixed> */
    private function present(SiteContractSnapshot $contract, object $account, string $side): array
    {
        $manager = $this->isManager($account, $contract, $side);
        $query = DB::table('contract_staff_tasks')->where('contract_id', $contract->id)->where('company_id', $account->company_id);
        if (! $manager) {
            $query->where('assigned_to_customer_account_id', $account->id);
        }
        $rows = $query->orderByRaw("case status when 'open' then 0 when 'done' then 1 else 2 end")->orderBy('due_date')->orderBy('task_number')->get();
        $ids = $rows->pluck('id')->all();
        $files = $ids === [] ? collect() : DB::table('contract_staff_task_files')->whereIn('task_id', $ids)->orderBy('kind')->orderBy('added_at')->orderBy('id')->get()->groupBy('task_id');
        $events = $ids === [] ? collect() : DB::table('contract_staff_task_events')->whereIn('task_id', $ids)->orderBy('sequence')->get()->groupBy('task_id');
        $staff = $manager ? $this->staff($contract, $account->company_id, $side) : [];
        $names = $staff + $this->names(array_merge(
            $rows->pluck('assigned_to_customer_account_id')->all(),
            $rows->pluck('assigned_by_customer_account_id')->all(),
            $events->flatten()->pluck('by_customer_account_id')->all(),
            $files->flatten()->pluck('by_customer_account_id')->all(),
        ));
        $timeZone = (string) (DB::table('projects')->where('id', $contract->projectId)->value('timezone') ?: 'Africa/Cairo');
        $today = now($timeZone)->toDateString();

        return [
            'side' => $side,
            'canGive' => $manager,
            'today' => $today,
            'timeZone' => $timeZone,
            'staff' => array_map(static fn (string $id, string $name): array => ['id' => $id, 'name' => $name], array_keys($staff), $staff),
            'tasks' => $rows->map(function (stdClass $row) use ($names, $files, $events, $manager, $account, $today, $timeZone): array {
                $due = $row->due_date === null ? null : substr((string) $row->due_date, 0, 10);
                $mine = $row->assigned_to_customer_account_id === $account->id;

                return [
                    'id' => (string) $row->id,
                    'number' => (int) $row->task_number,
                    'title' => (string) $row->title,
                    'notes' => $row->notes,
                    'dueDate' => $due,
                    // End of the due day in the project's time, so "late" means the day is over.
                    'dueAt' => $due === null ? null : Carbon::parse($due.' 23:59:59', $timeZone)->utc()->toISOString(),
                    'late' => $due !== null && $row->status === 'open' && $due < $today,
                    'link' => $row->link_href === null ? null : ['label' => (string) $row->link_label, 'href' => (string) $row->link_href],
                    'status' => (string) $row->status,
                    'assignee' => ['id' => (string) $row->assigned_to_customer_account_id, 'name' => $names[$row->assigned_to_customer_account_id] ?? ''],
                    'givenBy' => ['id' => (string) $row->assigned_by_customer_account_id, 'name' => $names[$row->assigned_by_customer_account_id] ?? ''],
                    'givenAt' => Carbon::parse((string) $row->created_at)->toISOString(),
                    'doneAt' => $row->done_at === null ? null : Carbon::parse((string) $row->done_at)->toISOString(),
                    'doneNote' => $row->done_note,
                    'recordVersion' => (int) $row->record_version,
                    'isMine' => $mine,
                    'canComplete' => $mine && $row->status === 'open',
                    'canReopen' => ($manager && $row->status !== 'open') || ($mine && $row->status === 'done'),
                    'canCancel' => $manager && $row->status === 'open',
                    'canChangeDue' => $manager && $row->status === 'open',
                    'canAddFile' => $row->status === 'open' && ($mine || $manager),
                    'files' => ($files[$row->id] ?? collect())->map(static fn (stdClass $file): array => [
                        'fileVersionId' => (string) $file->file_version_id, 'kind' => (string) $file->kind,
                        'filename' => (string) $file->filename, 'by' => $names[$file->by_customer_account_id] ?? '',
                        'addedAt' => Carbon::parse((string) $file->added_at)->toISOString(),
                    ])->values()->all(),
                    'history' => ($events[$row->id] ?? collect())->map(static fn (stdClass $event): array => [
                        'action' => (string) $event->action, 'by' => $names[$event->by_customer_account_id] ?? '',
                        'at' => Carbon::parse((string) $event->occurred_at)->toISOString(),
                    ])->values()->all(),
                ];
            })->values()->all(),
        ];
    }

    /**
     * @param  list<mixed>  $ids
     * @return array<string,string>
     */
    private function names(array $ids): array
    {
        $ids = array_values(array_unique(array_filter($ids, 'is_string')));

        return $ids === [] ? [] : DB::table('customer_accounts')->whereIn('id', $ids)->where('status', 'active')->orderBy('label')
            ->pluck('label', 'id')->map(static fn (mixed $v): string => (string) $v)->all();
    }

    /** @param  array<string,mixed>  $details */
    private function event(string $taskId, string $contractId, string $action, array $details, string $accountId, Carbon $at): void
    {
        $sequence = (int) DB::table('contract_staff_task_events')->where('task_id', $taskId)->lockForUpdate()->max('sequence') + 1;
        DB::table('contract_staff_task_events')->insert([
            'id' => (string) Str::uuid(), 'task_id' => $taskId, 'sequence' => $sequence, 'contract_id' => $contractId, 'action' => $action,
            'details' => json_encode($details, JSON_THROW_ON_ERROR), 'by_customer_account_id' => $accountId, 'occurred_at' => $at,
        ]);
    }
}
