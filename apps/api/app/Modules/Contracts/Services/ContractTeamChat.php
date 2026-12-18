<?php

namespace App\Modules\Contracts\Services;

use App\Models\User;
use App\Modules\Contracts\Events\ContractTeamChatActivity;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\DTOs\ScopedAccessRequest;
use App\Modules\IdentityAccess\Models\CustomerAccount;
use App\Modules\IdentityAccess\Policies\ScopedAccessPolicy;
use App\Modules\IdentityAccess\Repositories\Contracts\CustomerAccountRepository;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use Carbon\CarbonImmutable;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Str;
use Throwable;

/**
 * Contract team chat (owner decision 2026-12-06). One informal channel per contract. Anyone who can currently open the
 * contract (the same contract.read rule, including an effective execution appointment for consultants) may read and post;
 * nobody else can see that the channel exists. Messages are append only and kept with no automatic deletion. A message may
 * point at one formal record of the same contract, but it never approves, grades, certifies or changes anything.
 */
final readonly class ContractTeamChat
{
    public const PAGE_SIZE = 100;

    public const BODY_MAX = 4000;

    /** Record kinds a message may point at, and the table that proves the record belongs to the contract. */
    public const LINK_KINDS = [
        'site-drawing' => 'site_contractor_drawings',
        'site-inspection' => 'site_inspection_requests',
        'site-rfi' => 'site_rfis',
        'payment-claim' => 'payment_ipc_claims',
    ];

    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ScopedAccessPolicy $access,
        private CustomerAccountRepository $accounts,
        private ContractTeamChatReadMarks $readMarks,
        private ContractTeamChatTyping $typingMarks,
    ) {}

    /**
     * For the bell (owner request 16 Dec 2026): the newest message from someone else, at any time, and how many messages
     * from others this person has not seen. Only a person who can open the contract right now gets an answer; no text.
     *
     * @return array{latest:array{id:string,postedAt:mixed}|null,unread:int}|null
     */
    public function bellSummary(User $user, string $contractId): ?array
    {
        $context = $this->context($user, $contractId);
        if ($context === null) {
            return null;
        }
        $accountId = (string) $context['actor']->id;
        $row = DB::table('contract_team_chat_messages')
            ->where('contract_id', $contractId)
            ->where('author_customer_account_id', '!=', $accountId)
            ->orderByDesc('posted_at')->orderByDesc('id')
            ->first(['id', 'posted_at']);

        return [
            'latest' => $row === null ? null : ['id' => (string) $row->id, 'postedAt' => $row->posted_at],
            'unread' => $row === null ? 0 : $this->readMarks->unreadCount($contractId, $accountId),
        ];
    }

    /**
     * @param  bool  $markSeen  The person has the newest page on screen (the chat page asks for this); older pages and
     *                          the menu's own check never mark anything as read.
     * @return array{status:string,data?:array<string,mixed>}
     */
    public function read(User $user, string $contractId, ?string $beforeMessageId, bool $markSeen = false): array
    {
        $context = $this->context($user, $contractId);
        if ($context === null) {
            return ['status' => 'inaccessible'];
        }
        ['actor' => $actor, 'contract' => $contract] = $context;

        $query = DB::table('contract_team_chat_messages')->where('contract_id', $contractId);
        if ($beforeMessageId !== null) {
            $cursor = DB::table('contract_team_chat_messages')->where('contract_id', $contractId)->where('id', $beforeMessageId)->first(['posted_at', 'id']);
            if ($cursor === null) {
                return ['status' => 'invalid-cursor'];
            }
            $query->where(fn ($where) => $where->where('posted_at', '<', $cursor->posted_at)
                ->orWhere(fn ($tie) => $tie->where('posted_at', $cursor->posted_at)->where('id', '<', $cursor->id)));
        }
        $rows = $query->orderByDesc('posted_at')->orderByDesc('id')->limit(self::PAGE_SIZE + 1)->get();
        $hasMore = $rows->count() > self::PAGE_SIZE;
        $rows = $rows->take(self::PAGE_SIZE)->reverse()->values();

        $members = $this->members($contract);
        $memberIds = array_column($members, 'account_id');
        $authors = $this->people($rows->pluck('author_customer_account_id')->unique()->values()->all(), $contract);
        $formerMembers = array_values(array_filter($authors, fn (array $person): bool => ! in_array($person['account_id'], $memberIds, true)));
        if ($markSeen && $beforeMessageId === null && $rows->isNotEmpty()) {
            $this->readMarks->markSeenUpTo($contractId, $actor->id, $rows->last()->posted_at);
        }

        return ['status' => 'ready', 'data' => [
            'contract_id' => $contract->id,
            'project_id' => $contract->project_id,
            'contract_state' => $contract->state,
            'viewer' => ['account_id' => $actor->id, 'can_post' => true, 'unread_count' => $this->readMarks->unreadCount($contractId, $actor->id)],
            'members' => $members,
            'former_members' => $formerMembers,
            'messages' => $rows->map(fn (object $row): array => $this->present($row, $authors, $memberIds))->all(),
            'has_more' => $hasMore,
            'link_kinds' => array_keys(self::LINK_KINDS),
        ]];
    }

    /**
     * Who else is typing in this chat right now (owner request 16 Dec 2026). Names only; marks last a few seconds.
     *
     * @return array{status:'ready',data:array{typing:list<array<string,string>>}}|array{status:'inaccessible'}
     */
    public function typing(User $user, string $contractId): array
    {
        $context = $this->context($user, $contractId);
        if ($context === null) {
            return ['status' => 'inaccessible'];
        }

        return ['status' => 'ready', 'data' => ['typing' => $this->typingMarks->others($contractId, (string) $context['actor']->id)]];
    }

    /** @return array{status:'ready'|'inaccessible'} */
    public function setTyping(User $user, string $contractId, bool $typing): array
    {
        $context = $this->context($user, $contractId);
        if ($context === null) {
            return ['status' => 'inaccessible'];
        }
        ['actor' => $actor, 'contract' => $contract] = $context;
        if ($typing) {
            $this->typingMarks->mark($contractId, $this->person($actor, $contract));
        } else {
            $this->typingMarks->clear($contractId, (string) $actor->id);
        }
        $this->announce($contractId, 'typing');

        return ['status' => 'ready'];
    }

    /** Whether this person may listen to the contract's instant chat updates: the same rule as reading the chat. */
    public function canOpen(User $user, string $contractId): bool
    {
        return Str::isUuid($contractId) && $this->context($user, $contractId) !== null;
    }

    /**
     * Tells open chat pages to fetch now (owner request 18 Dec 2026). Best effort: if the instant connection is down the
     * message is still saved and the pages still find it on their regular check, so a failure here never fails the request.
     */
    private function announce(string $contractId, string $kind): void
    {
        try {
            broadcast(new ContractTeamChatActivity($contractId, $kind));
        } catch (Throwable $exception) {
            Log::warning('Team chat instant update not sent.', ['contract_id' => $contractId, 'kind' => $kind, 'error' => $exception->getMessage()]);
        }
    }

    /**
     * @param  array{body:string,linked_record?:array{kind:string,id:string}|null}  $input
     * @return array{status:string,data?:array<string,mixed>}
     */
    public function post(User $user, string $contractId, string $commandId, array $input, bool $mayRetry = true): array
    {
        $body = trim(str_replace("\r\n", "\n", $input['body']));
        if ($body === '' || mb_strlen($body) > self::BODY_MAX) {
            return ['status' => 'invalid-body'];
        }
        $link = $input['linked_record'] ?? null;
        if ($link !== null) {
            $link = ['kind' => $link['kind'], 'id' => strtolower($link['id'])];
        }

        try {
            /** @var array{status:string,data?:array<string,mixed>} $result */
            $result = DB::transaction(function () use ($user, $contractId, $commandId, $body, $link): array {
                $context = $this->context($user, $contractId);
                if ($context === null) {
                    return ['status' => 'inaccessible'];
                }
                ['actor' => $actor, 'contract' => $contract, 'role' => $role] = $context;
                $fingerprint = hash('sha256', json_encode(['contract_id' => $contractId, 'actor_id' => $actor->id, 'body' => $body, 'linked_record' => $link], JSON_THROW_ON_ERROR));

                $prior = DB::table('contract_team_chat_messages')->where('command_id', $commandId)->first();
                if ($prior !== null) {
                    return $this->replay($prior, $actor->id, $fingerprint, $contract);
                }
                if ($link !== null && ! $this->recordBelongsToContract($link['kind'], $link['id'], $contractId)) {
                    return ['status' => 'invalid-link'];
                }

                $now = CarbonImmutable::now('UTC');
                $id = (string) Str::uuid();
                DB::table('contract_team_chat_messages')->insert([
                    'id' => $id, 'project_id' => $contract->project_id, 'contract_id' => $contractId,
                    'author_customer_account_id' => $actor->id, 'author_company_id' => $actor->company_id, 'author_role_reference' => $role,
                    'body' => $body, 'linked_record_kind' => $link['kind'] ?? null, 'linked_record_id' => $link['id'] ?? null,
                    // Keep microseconds so messages posted in the same second stay in order.
                    'command_id' => $commandId, 'command_fingerprint' => $fingerprint, 'posted_at' => $now->format('Y-m-d H:i:s.u'), 'created_at' => $now->format('Y-m-d H:i:s.u'),
                ]);
                // The message text stays in its own table; the event only says that a message exists.
                DB::table('outbox_messages')->insert([
                    'id' => (string) Str::uuid(), 'event_id' => (string) Str::uuid(), 'event_type' => 'contracts.team-chat.message-posted', 'schema_version' => 1,
                    'aggregate_type' => 'contract', 'aggregate_id' => $contractId, 'scope_company_id' => $contract->owner_company_id, 'scope_project_id' => $contract->project_id,
                    'payload' => json_encode([
                        'message_id' => $id, 'contract_id' => $contractId, 'actor_customer_account_id' => $actor->id, 'role_reference' => $role,
                        'linked_record' => $link,
                    ], JSON_THROW_ON_ERROR),
                    'occurred_at' => $now, 'available_at' => $now, 'created_at' => $now, 'updated_at' => $now,
                ]);

                $row = DB::table('contract_team_chat_messages')->where('id', $id)->first();
                $authors = $this->people([$actor->id], $contract);

                return ['status' => 'accepted', 'data' => $this->present($row, $authors, [$actor->id])];
            });
        } catch (UniqueConstraintViolationException $exception) {
            if (! $mayRetry) {
                throw $exception;
            }

            // A concurrent request with the same Idempotency-Key won the insert; answer as a replay of it.
            return $this->post($user, $contractId, $commandId, $input, false);
        }
        if ($result['status'] === 'accepted') {
            // The message is out, so the person is no longer typing it.
            $this->typingMarks->clear($contractId, (string) ($result['data']['author']['account_id'] ?? ''));
            $this->announce($contractId, 'message');
        }

        return $result;
    }

    /** @return array{actor:CustomerAccount,contract:object,role:string}|null */
    private function context(User $user, string $contractId): ?array
    {
        $actor = $this->authority->customerAccountFor($user);
        $contract = DB::table('contracts')->where('id', $contractId)->first();
        if ($actor === null || $contract === null) {
            return null;
        }
        $roles = $this->readRoles($actor, $contract);

        return $roles === [] ? null : ['actor' => $actor, 'contract' => $contract, 'role' => $roles[0]];
    }

    /** @return list<string> */
    private function readRoles(CustomerAccount $account, object $contract): array
    {
        $isParty = in_array($account->company_id, [$contract->owner_company_id, $contract->awarded_company_id], true);

        return $this->access->authorizedRoleIds(new ScopedAccessRequest(
            $account->id,
            'contract.read',
            ScopedGrantScope::contract((string) $contract->project_id, (string) $contract->id),
            $isParty ? AppointmentRequirement::None : AppointmentRequirement::Execution,
            now(),
            phase: 'Contracts',
            recordState: (string) $contract->state,
        ));
    }

    /** @return list<array<string,mixed>> Everyone who can open the contract right now. */
    private function members(object $contract): array
    {
        $candidates = $this->access->candidateCustomerAccountIdsForContractAcrossCompanies((string) $contract->project_id, (string) $contract->id, 'contract.read', now());
        $members = [];
        foreach ($candidates as $accountId) {
            $account = $this->accounts->findWithCompany($accountId);
            if ($account === null || $account->company === null) {
                continue;
            }
            $roles = $this->readRoles($account, $contract);
            if ($roles !== []) {
                $members[] = [...$this->person($account, $contract), 'roles' => $roles];
            }
        }
        usort($members, fn (array $a, array $b): int => [$this->sideOrder($a['side']), $a['company_label'], $a['label']] <=> [$this->sideOrder($b['side']), $b['company_label'], $b['label']]);

        return $members;
    }

    /**
     * @param  list<string>  $accountIds
     * @return array<string,array<string,mixed>>
     */
    private function people(array $accountIds, object $contract): array
    {
        $people = [];
        foreach ($accountIds as $accountId) {
            $account = $this->accounts->findWithCompany((string) $accountId);
            if ($account !== null && $account->company !== null) {
                $people[(string) $accountId] = $this->person($account, $contract);
            }
        }

        return $people;
    }

    /** @return array{account_id:string,label:string,company_label:string,side:string} */
    private function person(CustomerAccount $account, object $contract): array
    {
        $side = match ($account->company_id) {
            $contract->owner_company_id => 'owner',
            $contract->awarded_company_id => 'contractor',
            default => 'consultant',
        };

        return ['account_id' => $account->id, 'label' => (string) $account->label, 'company_label' => (string) $account->company?->label, 'side' => $side];
    }

    private function sideOrder(string $side): int
    {
        return ['owner' => 0, 'consultant' => 1, 'contractor' => 2][$side] ?? 3;
    }

    private function recordBelongsToContract(string $kind, string $recordId, string $contractId): bool
    {
        $table = self::LINK_KINDS[$kind] ?? null;

        return $table !== null && DB::table($table)->where('id', $recordId)->where('contract_id', $contractId)->exists();
    }

    /** @return array{status:string,data?:array<string,mixed>} */
    private function replay(object $prior, string $actorId, string $fingerprint, object $contract): array
    {
        if ($prior->author_customer_account_id !== $actorId || $prior->contract_id !== $contract->id || ! hash_equals((string) $prior->command_fingerprint, $fingerprint)) {
            return ['status' => 'retry-conflict'];
        }

        return ['status' => 'replayed', 'data' => $this->present($prior, $this->people([$actorId], $contract), [$actorId])];
    }

    /**
     * @param  array<string,array<string,mixed>>  $authors
     * @param  list<string>  $memberIds
     * @return array<string,mixed>
     */
    private function present(object $row, array $authors, array $memberIds): array
    {
        $author = $authors[$row->author_customer_account_id] ?? ['account_id' => $row->author_customer_account_id, 'label' => '', 'company_label' => '', 'side' => 'consultant'];

        return [
            'message_id' => $row->id,
            'body' => $row->body,
            'posted_at' => CarbonImmutable::parse($row->posted_at, 'UTC')->toIso8601ZuluString('microsecond'),
            'author' => [...$author, 'role_reference' => $row->author_role_reference, 'current_member' => in_array($row->author_customer_account_id, $memberIds, true)],
            'linked_record' => $row->linked_record_kind === null ? null : ['kind' => $row->linked_record_kind, 'id' => $row->linked_record_id],
        ];
    }
}
