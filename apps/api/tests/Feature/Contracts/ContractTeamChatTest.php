<?php

namespace Tests\Feature\Contracts;

use App\Models\User;
use App\Modules\Contracts\Events\ContractTeamChatActivity;
use App\Modules\Contracts\Services\ContractTeamChat;
use App\Modules\IdentityAccess\Models\Company;
use App\Modules\IdentityAccess\Models\CustomerAccount;
use App\Modules\IdentityAccess\Models\CustomerAccountLoginIdentity;
use App\Modules\IdentityAccess\Models\ScopedAccessGrant;
use App\Modules\Projects\Models\Project;
use Illuminate\Broadcasting\BroadcastManager;
use Illuminate\Database\QueryException;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Event;
use Illuminate\Support\Str;
use Laravel\Passport\Passport;
use Tests\TestCase;

final class ContractTeamChatTest extends TestCase
{
    use RefreshDatabase;

    private const OWNER = '55000000-0000-0000-0000-000000000901';

    private const CONTRACTOR = '55000000-0000-0000-0000-000000000902';

    private const CONSULTANT = '55000000-0000-0000-0000-000000000903';

    private const RIVAL = '55000000-0000-0000-0000-000000000904';

    private const PROJECT = '75000000-0000-0000-0000-000000000901';

    private const CONTRACT = '76000000-0000-0000-0000-000000000901';

    private const OTHER_CONTRACT = '76000000-0000-0000-0000-000000000902';

    private const APPOINTMENT = '77000000-0000-0000-0000-000000000901';

    /** @var array<string,User> */
    private array $users = [];

    protected function setUp(): void
    {
        parent::setUp();
        foreach ([[self::OWNER, 'Owner Co', 'Client'], [self::CONTRACTOR, 'Builder Co', 'Contractor'], [self::CONSULTANT, 'Engineer Co', 'Consultant'], [self::RIVAL, 'Rival Co', 'Contractor']] as [$id, $label, $type]) {
            Company::query()->create(['id' => $id, 'label' => $label, 'company_types' => [$type], 'status' => 'active', 'record_version' => 1]);
        }
        Project::query()->create([
            'id' => self::PROJECT, 'label' => 'Chat project', 'owner_company_id' => self::OWNER,
            'creator_customer_user_id' => User::factory()->create()->id, 'status' => 'active', 'record_version' => 1,
            'business_revision' => 1, 'settings_version' => 1, 'timezone' => 'Africa/Cairo', 'currency' => 'EGP',
            'settings_source_refs' => ['fixture:contract-team-chat:v1'],
        ]);
        foreach ([self::CONTRACT, self::OTHER_CONTRACT] as $index => $contractId) {
            DB::table('contracts')->insert([
                'id' => $contractId, 'project_id' => self::PROJECT, 'owner_company_id' => self::OWNER,
                'awarded_company_id' => self::CONTRACTOR, 'tender_package_id' => '78000000-0000-0000-0000-00000000090'.$index,
                'tender_business_version' => 1,
                'accepted_loa_ref' => json_encode(['recordType' => 'tender.loa', 'recordId' => '78000000-0000-0000-0000-00000000091'.$index, 'businessVersion' => 1], JSON_THROW_ON_ERROR),
                'terms_file_version_id' => '79000000-0000-0000-0000-00000000090'.$index, 'state' => 'Active', 'programme_status' => 'PendingApproval',
                'site_activation' => 'Available', 'business_version' => 1, 'record_version' => 1, 'created_at' => now(), 'updated_at' => now(),
            ]);
        }
        $this->account('pm', self::OWNER, 'Owner PM', 'owner-project-manager');
        $this->account('sm', self::CONTRACTOR, 'Site Manager', 'contractor-site-manager');
        $this->account('re', self::CONSULTANT, 'Resident Engineer', 'resident-engineer');
        $this->account('rival', self::RIVAL, 'Rival Manager', 'contractor-site-manager');
        DB::table('execution_appointments')->insert([
            'id' => self::APPOINTMENT, 'project_id' => self::PROJECT, 'contract_id' => self::CONTRACT, 'company_id' => self::CONSULTANT,
            'effective_from' => now()->subDay(), 'effective_until' => now()->addYear(), 'status' => 'active', 'record_version' => 1, 'created_at' => now(), 'updated_at' => now(),
        ]);
    }

    public function test_people_on_the_contract_see_one_roster_and_an_empty_channel(): void
    {
        Passport::actingAs($this->users['re']);

        $response = $this->getJson($this->url())->assertOk()
            ->assertJsonPath('data.contract_id', self::CONTRACT)
            ->assertJsonPath('data.messages', [])
            ->assertJsonPath('data.has_more', false)
            ->assertJsonPath('data.viewer.can_post', true);

        $members = collect($response->json('data.members'));
        self::assertSame(['Owner PM', 'Resident Engineer', 'Site Manager'], $members->pluck('label')->all(), 'owner, then consultant, then contractor');
        self::assertSame(['owner', 'consultant', 'contractor'], $members->pluck('side')->all());
        self::assertNotContains('Rival Manager', $members->pluck('label')->all(), 'a grant without being a party or appointed is not membership');
    }

    public function test_a_member_posts_a_message_that_every_member_reads_and_retries_are_safe(): void
    {
        Passport::actingAs($this->users['sm']);
        $posted = $this->postJson($this->url('/messages'), ['body' => "  Concrete pour moved to Thursday.\r\nPlease confirm.  "], ['Idempotency-Key' => 'chat-1'])
            ->assertCreated()
            ->assertJsonPath('data.body', "Concrete pour moved to Thursday.\nPlease confirm.")
            ->assertJsonPath('data.author.label', 'Site Manager')
            ->assertJsonPath('data.author.company_label', 'Builder Co')
            ->assertJsonPath('data.author.role_reference', 'contractor-site-manager')
            ->assertJsonPath('data.linked_record', null);

        $this->postJson($this->url('/messages'), ['body' => "Concrete pour moved to Thursday.\nPlease confirm."], ['Idempotency-Key' => 'chat-1'])
            ->assertOk()->assertJsonPath('data.message_id', $posted->json('data.message_id'));
        $this->postJson($this->url('/messages'), ['body' => 'Something else'], ['Idempotency-Key' => 'chat-1'])
            ->assertStatus(409)->assertJsonPath('error.code', 'COMMAND_ID_REUSED');
        self::assertSame(1, DB::table('contract_team_chat_messages')->count());

        $event = DB::table('outbox_messages')->where('event_type', 'contracts.team-chat.message-posted')->sole();
        self::assertSame(self::CONTRACT, $event->aggregate_id);
        self::assertStringNotContainsString('Concrete', (string) $event->payload, 'the message text stays out of the outbox');

        Passport::actingAs($this->users['pm']);
        $this->getJson($this->url())->assertOk()
            ->assertJsonCount(1, 'data.messages')
            ->assertJsonPath('data.messages.0.body', "Concrete pour moved to Thursday.\nPlease confirm.")
            ->assertJsonPath('data.messages.0.author.current_member', true);
    }

    public function test_outsiders_cannot_read_or_post_and_learn_nothing(): void
    {
        Passport::actingAs($this->users['rival']);
        $this->getJson($this->url())->assertNotFound()->assertJsonPath('error.code', 'CONTRACT_NOT_FOUND');
        $this->postJson($this->url('/messages'), ['body' => 'Hello'], ['Idempotency-Key' => 'rival-1'])
            ->assertNotFound()->assertJsonPath('error.code', 'CONTRACT_NOT_FOUND');
        self::assertSame(0, DB::table('contract_team_chat_messages')->count());
    }

    public function test_a_consultant_loses_the_channel_when_the_appointment_ends_and_shows_as_a_former_member(): void
    {
        Passport::actingAs($this->users['re']);
        $this->postJson($this->url('/messages'), ['body' => 'Inspection at 9.'], ['Idempotency-Key' => 're-1'])->assertCreated();

        DB::table('execution_appointments')->where('id', self::APPOINTMENT)->update(['effective_until' => now()->subMinute()]);
        $this->getJson($this->url())->assertNotFound();
        $this->postJson($this->url('/messages'), ['body' => 'Still here?'], ['Idempotency-Key' => 're-2'])->assertNotFound();

        Passport::actingAs($this->users['pm']);
        $response = $this->getJson($this->url())->assertOk()
            ->assertJsonPath('data.messages.0.author.current_member', false)
            ->assertJsonPath('data.former_members.0.label', 'Resident Engineer');
        self::assertNotContains('Resident Engineer', collect($response->json('data.members'))->pluck('label')->all());
    }

    public function test_a_message_may_point_only_at_a_record_of_the_same_contract(): void
    {
        $claim = $this->paymentClaim(self::CONTRACT);
        $foreign = $this->paymentClaim(self::OTHER_CONTRACT);
        Passport::actingAs($this->users['pm']);

        $this->postJson($this->url('/messages'), ['body' => 'See this claim', 'linked_record' => ['kind' => 'payment-claim', 'id' => $foreign]], ['Idempotency-Key' => 'link-1'])
            ->assertStatus(422)->assertJsonPath('error.code', 'LINKED_RECORD_NOT_FOUND');
        $this->postJson($this->url('/messages'), ['body' => 'See this claim', 'linked_record' => ['kind' => 'site-ncr', 'id' => $claim]], ['Idempotency-Key' => 'link-2'])
            ->assertStatus(422)->assertJsonPath('error.code', 'INVALID_REQUEST');
        $this->postJson($this->url('/messages'), ['body' => 'See this claim', 'linked_record' => ['kind' => 'payment-claim', 'id' => strtoupper($claim)]], ['Idempotency-Key' => 'link-3'])
            ->assertCreated()->assertJsonPath('data.linked_record', ['kind' => 'payment-claim', 'id' => $claim]);
    }

    public function test_messages_are_validated_and_can_never_be_edited_or_deleted(): void
    {
        Passport::actingAs($this->users['pm']);
        $this->postJson($this->url('/messages'), ['body' => '   '], ['Idempotency-Key' => 'blank-1'])->assertStatus(422);
        $this->postJson($this->url('/messages'), ['body' => str_repeat('a', 4001)], ['Idempotency-Key' => 'long-1'])
            ->assertStatus(422)->assertJsonPath('error.code', 'INVALID_MESSAGE');
        $this->postJson($this->url('/messages'), ['body' => 'Hi', 'approve' => true], ['Idempotency-Key' => 'extra-1'])
            ->assertStatus(422)->assertJsonPath('error.code', 'INVALID_REQUEST');
        $this->postJson($this->url('/messages'), ['body' => 'Hi'])->assertStatus(422)->assertJsonPath('error.code', 'INVALID_IDEMPOTENCY_KEY');
        $this->postJson($this->url('/messages'), ['body' => 'Kept for good.'], ['Idempotency-Key' => 'kept-1'])->assertCreated();

        try {
            DB::table('contract_team_chat_messages')->update(['body' => 'Rewritten']);
            self::fail('Messages must be append only.');
        } catch (QueryException) {
        }
        try {
            DB::table('contract_team_chat_messages')->delete();
            self::fail('Messages must be append only.');
        } catch (QueryException) {
        }
        self::assertSame('Kept for good.', DB::table('contract_team_chat_messages')->value('body'));
    }

    public function test_older_messages_load_page_by_page(): void
    {
        Passport::actingAs($this->users['pm']);
        for ($i = 1; $i <= 101; $i++) {
            $this->postJson($this->url('/messages'), ['body' => "Note {$i}"], ['Idempotency-Key' => "page-{$i}"])->assertCreated();
        }
        $first = $this->getJson($this->url())->assertOk()->assertJsonCount(100, 'data.messages')->assertJsonPath('data.has_more', true);
        self::assertSame('Note 2', $first->json('data.messages.0.body'));
        self::assertSame('Note 101', $first->json('data.messages.99.body'));

        $this->getJson($this->url().'?before='.$first->json('data.messages.0.message_id'))->assertOk()
            ->assertJsonCount(1, 'data.messages')->assertJsonPath('data.messages.0.body', 'Note 1')->assertJsonPath('data.has_more', false);
        $this->getJson($this->url().'?before='.Str::uuid())->assertStatus(422);
    }

    public function test_each_person_gets_their_own_unread_count_that_only_the_open_chat_clears(): void
    {
        // Owner request 16 Dec 2026: an unread count next to Team chat in the menu.
        Passport::actingAs($this->users['sm']);
        $this->postJson($this->url('/messages'), ['body' => 'Pour on Thursday'], ['Idempotency-Key' => 'unread-1'])->assertCreated();
        $this->postJson($this->url('/messages'), ['body' => 'Rebar delivered'], ['Idempotency-Key' => 'unread-2'])->assertCreated();
        $this->getJson($this->url())->assertOk()->assertJsonPath('data.viewer.unread_count', 0, 'your own messages are never unread');

        Passport::actingAs($this->users['pm']);
        $this->getJson($this->url())->assertOk()->assertJsonPath('data.viewer.unread_count', 2);
        $this->getJson($this->url())->assertOk()->assertJsonPath('data.viewer.unread_count', 2, 'the menu check marks nothing read');
        $this->getJson($this->url().'?seen=1')->assertOk()->assertJsonPath('data.viewer.unread_count', 0);

        $this->travel(1)->seconds();
        Passport::actingAs($this->users['re']);
        $this->postJson($this->url('/messages'), ['body' => 'Inspection at 10'], ['Idempotency-Key' => 'unread-3'])->assertCreated();
        $this->getJson($this->url())->assertOk()->assertJsonPath('data.viewer.unread_count', 2, 'each person has their own mark');

        Passport::actingAs($this->users['pm']);
        $page = $this->getJson($this->url())->assertOk()->assertJsonPath('data.viewer.unread_count', 1);
        $this->getJson($this->url().'?seen=1&before='.$page->json('data.messages.2.message_id'))->assertOk()
            ->assertJsonPath('data.viewer.unread_count', 1, 'an older page never marks anything read');
        $this->getJson($this->url().'?seen=1')->assertOk()->assertJsonPath('data.viewer.unread_count', 0);
        self::assertSame(1, DB::table('contract_team_chat_reads')->where('contract_id', self::CONTRACT)->where('customer_account_id', $this->accountId('pm'))->count());

        $this->getJson($this->url().'?seen=yes')->assertStatus(422);
        Passport::actingAs($this->users['rival']);
        $this->getJson($this->url().'?seen=1')->assertNotFound();
        self::assertSame(0, DB::table('contract_team_chat_reads')->where('customer_account_id', $this->accountId('rival'))->count());
    }

    public function test_open_chats_are_told_at_once_about_new_messages_and_typing_without_any_text(): void
    {
        // Owner request 18 Dec 2026: instant team chat over a WebSocket connection.
        Event::fake([ContractTeamChatActivity::class]);
        Passport::actingAs($this->users['sm']);
        $this->postJson($this->url('/typing'), ['typing' => true])->assertOk();
        $this->postJson($this->url('/messages'), ['body' => 'Pour at 7.'], ['Idempotency-Key' => 'instant-1'])->assertCreated();
        $this->postJson($this->url('/messages'), ['body' => 'Pour at 7.'], ['Idempotency-Key' => 'instant-1'])->assertOk();

        $kinds = [];
        Event::assertDispatched(ContractTeamChatActivity::class, function (ContractTeamChatActivity $event) use (&$kinds): bool {
            $kinds[] = $event->kind;
            self::assertSame(['private-contract-team-chat.'.self::CONTRACT], array_map(fn ($channel): string => $channel->name, $event->broadcastOn()));
            self::assertSame(['kind' => $event->kind], $event->broadcastWith(), 'no text and no names go out');

            return true;
        });
        self::assertSame(['typing', 'message'], $kinds, 'a replayed message is not announced twice');

        Passport::actingAs($this->users['rival']);
        $this->postJson($this->url('/typing'), ['typing' => true])->assertNotFound();
        Event::assertDispatchedTimes(ContractTeamChatActivity::class, 2);
    }

    public function test_only_people_who_can_open_the_contract_may_listen(): void
    {
        $chat = app(ContractTeamChat::class);
        self::assertTrue($chat->canOpen($this->users['pm'], self::CONTRACT));
        self::assertTrue($chat->canOpen($this->users['re'], self::CONTRACT));
        self::assertFalse($chat->canOpen($this->users['rival'], self::CONTRACT));
        self::assertFalse($chat->canOpen($this->users['pm'], 'not-a-uuid'));
        DB::table('execution_appointments')->where('id', self::APPOINTMENT)->update(['effective_until' => now()->subMinute()]);
        self::assertFalse($chat->canOpen($this->users['re'], self::CONTRACT), 'listening ends with the appointment');
    }

    public function test_the_listen_check_signs_only_for_people_on_the_contract(): void
    {
        config(['broadcasting.default' => 'reverb', 'broadcasting.connections.reverb' => [
            'driver' => 'reverb', 'key' => 'test-key', 'secret' => 'test-secret', 'app_id' => '1',
            'options' => ['host' => '127.0.0.1', 'port' => 8085, 'scheme' => 'http', 'useTLS' => false],
        ]]);
        // Channels belong to the broadcaster chosen at start-up; on the live server that is Reverb from the beginning.
        app(BroadcastManager::class)->purge();
        require base_path('routes/channels.php');
        $channel = 'private-contract-team-chat.'.self::CONTRACT;

        Passport::actingAs($this->users['pm']);
        $auth = $this->postJson('/api/broadcasting/auth', ['socket_id' => '1234.5678', 'channel_name' => $channel])->assertOk()->json('auth');
        self::assertSame('test-key:'.hash_hmac('sha256', '1234.5678:'.$channel, 'test-secret'), $auth);

        Passport::actingAs($this->users['rival']);
        $this->postJson('/api/broadcasting/auth', ['socket_id' => '1234.5678', 'channel_name' => $channel])->assertForbidden();
    }

    public function test_a_broken_instant_connection_never_stops_a_message(): void
    {
        config(['broadcasting.default' => 'reverb', 'broadcasting.connections.reverb' => [
            'driver' => 'reverb', 'key' => 'k', 'secret' => 's', 'app_id' => '1',
            'options' => ['host' => '127.0.0.1', 'port' => 1, 'scheme' => 'http', 'useTLS' => false],
            'client_options' => ['timeout' => 1],
        ]]);
        Passport::actingAs($this->users['sm']);
        $this->postJson($this->url('/messages'), ['body' => 'Still saved.'], ['Idempotency-Key' => 'offline-1'])->assertCreated();
        $this->postJson($this->url('/typing'), ['typing' => true])->assertOk();
        self::assertSame(1, DB::table('contract_team_chat_messages')->count());
    }

    private function url(string $suffix = ''): string
    {
        return '/api/v1/contracts/'.self::CONTRACT.'/team-chat'.$suffix;
    }

    public function test_the_bell_tells_other_members_about_a_new_message_without_its_text(): void
    {
        Passport::actingAs($this->users['sm']);
        $this->postJson($this->url('/messages'), ['body' => 'Secret concrete price is 9000.'], ['Idempotency-Key' => 'bell-1'])->assertCreated();
        $messageId = DB::table('contract_team_chat_messages')->value('id');

        $own = $this->getJson('/api/v1/me/notifications')->assertOk()->json('data.items');
        self::assertSame([], array_values(array_filter($own, fn (array $item): bool => $item['kind'] === 'team-chat-message')), 'the author is not told about their own message');

        Passport::actingAs($this->users['pm']);
        $response = $this->getJson('/api/v1/me/notifications')->assertOk();
        $items = array_values(array_filter($response->json('data.items'), fn (array $item): bool => $item['kind'] === 'team-chat-message'));
        self::assertCount(1, $items);
        self::assertSame($messageId, $items[0]['id']);
        self::assertSame('/dashboard/projects/'.self::PROJECT.'/contracts/'.self::CONTRACT.'/chat', $items[0]['targetPath']);
        self::assertStringNotContainsString('Secret', $response->getContent());
        $this->postJson('/api/v1/me/notifications/'.$messageId.'/commands:read', [])->assertOk();
        $read = collect($this->getJson('/api/v1/me/notifications')->json('data.items'))->firstWhere('kind', 'team-chat-message');
        self::assertNotNull($read['readAt']);

        Passport::actingAs($this->users['rival']);
        self::assertSame([], $this->getJson('/api/v1/me/notifications')->assertOk()->json('data.items'));
    }

    public function test_the_bell_counts_unseen_chat_messages_and_shares_one_read_mark_with_the_chat(): void
    {
        // Owner request 16 Dec 2026: the unread chat count on the bell too, the same number as in the menu.
        Passport::actingAs($this->users['sm']);
        foreach (['One', 'Two', 'Three'] as $i => $body) {
            $this->postJson($this->url('/messages'), ['body' => $body], ['Idempotency-Key' => "bell-count-{$i}"])->assertCreated();
        }
        $chatItem = fn (): ?array => collect($this->getJson('/api/v1/me/notifications')->assertOk()->json('data.items'))->firstWhere('kind', 'team-chat-message');

        Passport::actingAs($this->users['pm']);
        $feed = $this->getJson('/api/v1/me/notifications')->assertOk();
        self::assertSame(3, $chatItem()['unreadMessages']);
        self::assertNull($chatItem()['readAt']);
        self::assertSame(3, $feed->json('data.unreadCount'), 'each unseen message counts on the bell');

        $this->getJson($this->url().'?seen=1')->assertOk();
        self::assertSame(0, $chatItem()['unreadMessages'], 'opening the chat clears the bell too');
        self::assertNotNull($chatItem()['readAt']);
        self::assertSame(0, $this->getJson('/api/v1/me/notifications')->json('data.unreadCount'));

        $this->travel(1)->seconds();
        Passport::actingAs($this->users['sm']);
        $this->postJson($this->url('/messages'), ['body' => 'Four'], ['Idempotency-Key' => 'bell-count-4'])->assertCreated();
        Passport::actingAs($this->users['pm']);
        self::assertSame(1, $chatItem()['unreadMessages'], 'a newer message makes it unread again');
        self::assertSame(1, $this->getJson($this->url())->json('data.viewer.unread_count'));

        $this->postJson('/api/v1/me/notifications/commands:read-all', [])->assertOk();
        self::assertSame(0, $this->getJson($this->url())->json('data.viewer.unread_count'), 'marking the bell read clears the menu count');
        self::assertSame(0, $chatItem()['unreadMessages']);

        Passport::actingAs($this->users['re']);
        self::assertSame(4, $chatItem()['unreadMessages'], 'another person keeps their own count');
    }

    public function test_others_see_who_is_typing_for_a_few_seconds_and_never_what(): void
    {
        // Owner request 16 Dec 2026: a typing indicator in the team chat.
        $typing = fn (): array => array_column($this->getJson($this->url('/typing'))->assertOk()->json('data.typing'), 'account_id');
        $sm = $this->accountId('sm');

        Passport::actingAs($this->users['sm']);
        $this->postJson($this->url('/typing'), ['typing' => true])->assertOk();
        self::assertSame([], $typing(), 'you never see yourself typing');
        $this->postJson($this->url('/typing'), ['typing' => true, 'body' => 'draft'])->assertStatus(422);
        $this->postJson($this->url('/typing'), ['typing' => 'yes'])->assertStatus(422);

        Passport::actingAs($this->users['pm']);
        self::assertSame([$sm], $typing());
        $person = $this->getJson($this->url('/typing'))->json('data.typing.0');
        self::assertSame(['account_id', 'label', 'company_label', 'side'], array_keys($person), 'a name and company only');

        $this->travel(7)->seconds();
        self::assertSame([], $typing(), 'a mark ends by itself after a few seconds');

        Passport::actingAs($this->users['sm']);
        $this->postJson($this->url('/typing'), ['typing' => true])->assertOk();
        $this->postJson($this->url('/typing'), ['typing' => false])->assertOk();
        Passport::actingAs($this->users['pm']);
        self::assertSame([], $typing(), 'stopping clears it at once');

        Passport::actingAs($this->users['sm']);
        $this->postJson($this->url('/typing'), ['typing' => true])->assertOk();
        $this->postJson($this->url('/messages'), ['body' => 'Sent.'], ['Idempotency-Key' => 'typing-sent'])->assertCreated();
        Passport::actingAs($this->users['pm']);
        self::assertSame([], $typing(), 'sending the message clears it');

        Passport::actingAs($this->users['rival']);
        $this->getJson($this->url('/typing'))->assertNotFound();
        $this->postJson($this->url('/typing'), ['typing' => true])->assertNotFound();
        self::assertSame(0, DB::table('contract_team_chat_messages')->where('body', 'like', '%draft%')->count());
    }

    public function test_the_bell_reports_access_that_ended_to_the_person_their_company_and_the_owner_only(): void
    {
        $grant = DB::table('scoped_access_grants')
            ->where('customer_account_id', CustomerAccount::query()->where('label', 'Site Manager')->value('id'))->value('id');
        DB::table('scoped_access_grants')->where('id', $grant)->update(['status' => 'revoked', 'revoked_at' => now()]);

        Passport::actingAs($this->users['sm']);
        $own = collect($this->getJson('/api/v1/me/notifications')->assertOk()->json('data.items'))->firstWhere('kind', 'access-ended');
        self::assertSame($grant, $own['id']);
        self::assertSame('Chat project', $own['projectLabel']);
        self::assertSame('/dashboard/projects', $own['targetPath']);

        Passport::actingAs($this->users['pm']);
        $left = collect($this->getJson('/api/v1/me/notifications')->assertOk()->json('data.items'))->firstWhere('kind', 'team-member-left');
        self::assertSame('Site Manager', $left['personLabel']);
        self::assertSame('Contractor Site Manager', $left['roleLabel']);

        Passport::actingAs($this->users['re']);
        $kinds = array_column($this->getJson('/api/v1/me/notifications')->assertOk()->json('data.items'), 'kind');
        self::assertNotContains('team-member-left', $kinds, 'another company that does not own the project is told nothing');
        self::assertNotContains('access-ended', $kinds);
    }

    private function accountId(string $key): string
    {
        return (string) CustomerAccountLoginIdentity::query()->where('user_id', $this->users[$key]->id)->value('customer_account_id');
    }

    private function account(string $key, string $companyId, string $label, string $role): void
    {
        $user = User::factory()->create();
        $accountId = (string) Str::uuid();
        CustomerAccount::query()->create(['id' => $accountId, 'company_id' => $companyId, 'label' => $label, 'status' => 'active', 'record_version' => 1]);
        CustomerAccountLoginIdentity::query()->create(['customer_account_id' => $accountId, 'user_id' => $user->id]);
        ScopedAccessGrant::query()->create([
            'id' => (string) Str::uuid(), 'customer_account_id' => $accountId, 'company_id' => $companyId, 'role_id' => $role,
            'permission_ids' => ['contract.read'], 'context' => [],
            'restrictions' => ['phases' => ['ALL_PHASES'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['ALL_RECORD_STATES']],
            'scope_kind' => 'contract', 'scope_company_id' => null, 'scope_project_id' => self::PROJECT, 'scope_tender_id' => null,
            'scope_contract_id' => self::CONTRACT, 'effective_from' => now()->subHour(), 'effective_until' => now()->addDay(),
            'grantor_customer_account_id' => $accountId, 'grant_version' => 1, 'record_version' => 1, 'status' => 'active', 'revoked_at' => null,
        ]);
        $this->users[$key] = $user;
    }

    private function paymentClaim(string $contractId): string
    {
        $id = (string) Str::uuid();
        DB::table('payment_ipc_claims')->insert([
            'id' => $id, 'project_id' => self::PROJECT, 'contract_id' => $contractId, 'contract_business_version' => 1,
            'contractor_company_id' => self::CONTRACTOR, 'submitted_by_customer_account_id' => CustomerAccount::query()->where('label', 'Site Manager')->value('id'),
            'state' => 'submitted', 'business_version' => 1, 'submitted_at' => now(), 'created_at' => now(), 'updated_at' => now(),
        ]);

        return $id;
    }
}
