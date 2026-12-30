<?php

namespace Tests\Feature\Purchasing;

use App\Modules\IdentityAccess\Models\ScopedAccessGrant;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Testing\TestResponse;

/** Spec 364 parts 2 and 3: material requests on a signed BOQ line and their approval inside the company. */
final class MaterialRequestTest extends PurchasingTestCase
{
    /** @param array<string,mixed> $extra */
    private function ask(string $by, string $quantity = '20', array $extra = []): TestResponse
    {
        return $this->as($by)->postJson($this->path(), $extra + [
            'requestId' => (string) Str::uuid(), 'workItemId' => self::STEEL, 'neededBy' => '2027-01-10', 'place' => 'Block A, 2nd floor', 'note' => null,
            'overNeedReason' => null, 'lines' => [['material' => 'Steel bars', 'detail' => '16 mm', 'unit' => 'ton', 'quantity' => $quantity]],
        ]);
    }

    private function decide(string $by, string $id, string $decision, int $version, ?string $note = null): TestResponse
    {
        return $this->as($by)->postJson($this->path("/{$id}/commands:decide"), ['decision' => $decision, 'note' => $note, 'recordVersion' => $version]);
    }

    private function linkSteel(string $by = 'siteManager'): TestResponse
    {
        return $this->as($by)->putJson($this->path('/boq-link'), ['workItemId' => self::STEEL, 'rateItemId' => self::LIBRARY_STEEL, 'unitsConfirmed' => false]);
    }

    /** @return array<string,mixed> */
    private function request(TestResponse $response, string $id): array
    {
        return collect($response->json('data.requests'))->firstWhere('id', $id);
    }

    public function test_the_line_need_comes_from_the_signed_boq_and_the_linked_item_with_waste_and_never_shows_a_cost(): void
    {
        $this->as('siteEngineer')->getJson($this->path())->assertOk()->assertJsonPath('data.workItems.0.code', 'C-06')
            ->assertJsonPath('data.workItems.0.materials', null)->assertJsonPath('data.workItems.0.link', null)->assertJsonPath('data.canLink', false);
        $this->linkSteel('siteEngineer')->assertForbidden();
        $linked = $this->linkSteel()->assertOk();
        $linked->assertJsonPath('data.workItems.0.materials', [['name' => 'Steel bars', 'unit' => 'ton', 'need' => '126.000', 'askedBefore' => '0.000']]);

        $first = $this->ask('siteEngineer', '60')->assertCreated();
        $answer = $this->ask('siteEngineer', '14', ['lines' => [
            ['material' => 'Steel bars', 'detail' => '16 mm', 'unit' => 'ton', 'quantity' => '14'], ['material' => 'steel  BARS', 'detail' => '10 mm', 'unit' => 'Ton', 'quantity' => '6'],
        ]])->assertCreated();
        $second = $this->request($answer, $answer->json('data.requestId'));
        $this->assertSame(2, $second['number']);
        $this->assertSame('waiting-manager', $second['status']);
        $this->assertFalse($second['overNeed']);
        $this->assertSame(['60.000', '60.000'], array_column($second['lines'], 'askedBefore'));
        $this->assertSame(['126.000', '126.000'], array_column($second['lines'], 'need'));
        $answer->assertJsonPath('data.workItems.0.materials.0.askedBefore', '80.000');

        // Quantities only: no cost, supplier, limit or labour rate reaches anyone here.
        $items = $this->as('siteManager')->getJson($this->path('/library-items'))->assertOk()->assertJsonPath('data.items.0.materials', ['Steel bars']);
        foreach ([$answer, $items, $first] as $response) {
            foreach (['42000', '777', 'unitCost', 'cost', 'supplier', 'buyerLimit'] as $secret) {
                $this->assertStringNotContainsStringIgnoringCase($secret, $response->getContent());
            }
        }
    }

    public function test_a_request_within_the_need_goes_to_the_site_manager_and_one_above_it_to_the_director_with_a_reason(): void
    {
        $this->linkSteel()->assertOk();
        $within = $this->ask('siteEngineer', '100')->assertCreated()->json('data.requestId');
        $this->ask('siteEngineer', '26.001')->assertUnprocessable()->assertJsonPath('error.code', 'REASON_REQUIRED');
        $overAnswer = $this->ask('siteEngineer', '26.001', ['overNeedReason' => 'Two columns were enlarged.'])->assertCreated();
        $over = $overAnswer->json('data.requestId');
        $this->assertSame('waiting-director', $this->request($overAnswer, $over)['status']);
        $this->assertSame(['Synthetic director', 'Synthetic engineerDirector'], $this->request($overAnswer, $over)['approvers']);

        $this->decide('siteManager', $over, 'approve', 1)->assertForbidden();
        $this->decide('buyer', $within, 'approve', 1)->assertForbidden();
        $this->decide('director', $within, 'approve', 1)->assertForbidden();
        $approved = $this->decide('siteManager', $within, 'approve', 1)->assertOk();
        $this->assertSame('approved', $this->request($approved, $within)['status']);
        $this->assertSame('Synthetic siteManager', $this->request($approved, $within)['decidedBy']);
        $this->decide('siteManager', $within, 'approve', 1)->assertConflict()->assertJsonPath('error.code', 'VERSION_CONFLICT');
        $this->assertSame('approved', $this->request($this->decide('director', $over, 'approve', 1)->assertOk(), $over)['status']);

        // Exactly the need is not above it, and a material the linked item does not list is.
        DB::table('purchasing_material_requests')->update(['status' => 'cancelled']);
        $exact = $this->ask('siteEngineer', '126')->assertCreated();
        $this->assertSame('waiting-manager', $this->request($exact, $exact->json('data.requestId'))['status']);
        $this->ask('siteEngineer', '1', ['lines' => [['material' => 'Tie wire', 'detail' => null, 'unit' => 'kg', 'quantity' => '1']]])
            ->assertUnprocessable()->assertJsonPath('error.code', 'REASON_REQUIRED');
    }

    public function test_nobody_approves_their_own_request_whatever_jobs_they_hold(): void
    {
        $answer = $this->ask('siteManager')->assertCreated();
        $id = $answer->json('data.requestId');
        $this->assertSame('waiting-director', $this->request($answer, $id)['status']);
        $this->decide('siteManager', $id, 'approve', 1)->assertForbidden();

        $this->linkSteel()->assertOk();
        $answer = $this->ask('engineerDirector', '500', ['overNeedReason' => 'Design changed.'])->assertCreated();
        $own = $answer->json('data.requestId');
        $this->assertSame(['Synthetic director'], $this->request($answer, $own)['approvers']);
        $this->assertFalse($this->request($answer, $own)['canDecide']);
        $this->decide('engineerDirector', $own, 'approve', 1)->assertForbidden()->assertJsonPath('error.code', 'OWN_REQUEST');
        $this->decide('director', $own, 'approve', 1)->assertOk();

        // With no other Director the request says that nobody can approve it.
        ScopedAccessGrant::query()->where('customer_account_id', self::PEOPLE['director'][0])->update(['status' => 'revoked', 'revoked_at' => now()]);
        $answer = $this->ask('engineerDirector', '500', ['overNeedReason' => 'Design changed again.'])->assertCreated();
        $stuck = $this->request($answer, $answer->json('data.requestId'));
        $this->assertSame([], $stuck['approvers']);
        $this->assertSame('contractor-director', $stuck['approverJob']);
    }

    public function test_sent_back_needs_a_reason_and_the_writer_changes_and_sends_it_again(): void
    {
        $id = $this->ask('siteEngineer', '20')->assertCreated()->json('data.requestId');
        $this->decide('siteManager', $id, 'send-back', 1)->assertUnprocessable();
        $back = $this->decide('siteManager', $id, 'send-back', 1, 'Ask for 10 tonnes only.')->assertOk();
        $this->assertSame('Ask for 10 tonnes only.', $this->request($back, $id)['decisionNote']);
        $back->assertJsonPath('data.workItems.0.askedBefore', []);

        $body = ['workItemId' => self::STEEL, 'neededBy' => '2027-01-12', 'place' => 'Block A', 'note' => null, 'overNeedReason' => null, 'recordVersion' => 2,
            'lines' => [['material' => 'Steel bars', 'detail' => null, 'unit' => 'ton', 'quantity' => '10']]];
        $this->as('engineerDirector')->putJson($this->path("/{$id}"), $body)->assertForbidden();
        $again = $this->as('siteEngineer')->putJson($this->path("/{$id}"), $body)->assertOk();
        $row = $this->request($again, $id);
        $this->assertSame([1, 2, 'waiting-manager', '10.000', null], [$row['number'], $row['round'], $row['status'], $row['lines'][0]['quantity'], $row['decisionNote']]);
        $this->assertSame(['sent', 'sent-back', 'sent'], array_column($row['history'], 'action'));
        $this->assertSame('Ask for 10 tonnes only.', $row['history'][1]['note']);
    }

    public function test_approval_works_the_need_out_again_and_moves_a_request_that_is_now_above_it_to_the_director(): void
    {
        $id = $this->ask('siteEngineer', '200')->assertCreated()->json('data.requestId');
        $this->linkSteel()->assertOk();
        $this->decide('siteManager', $id, 'approve', 1)->assertConflict()->assertJsonPath('error.code', 'NEEDS_DIRECTOR');
        $row = $this->request($this->as('director')->getJson($this->path())->assertOk(), $id);
        $this->assertSame(['waiting-director', true, true, 2], [$row['status'], $row['overNeed'], $row['canDecide'], $row['recordVersion']]);
        $this->assertSame(['126.000', true], [$row['lines'][0]['need'], $row['lines'][0]['listed']]);
        $done = $this->decide('director', $id, 'approve', 2)->assertOk();
        $this->assertSame('126.000', $this->request($done, $id)['lines'][0]['need']);
    }

    public function test_a_phone_resend_is_filed_once_and_a_late_surprise_above_the_need_still_arrives(): void
    {
        $this->linkSteel()->assertOk();
        $phone = ['requestId' => (string) Str::uuid(), 'savedOnPhoneAt' => '2026-12-23T06:30:00.000Z', 'neededBy' => '2026-12-22'];
        $this->ask('siteEngineer', '20', $phone)->assertCreated();
        $again = $this->ask('siteEngineer', '20', $phone)->assertOk();
        $this->assertCount(1, $again->json('data.requests'));
        $this->assertSame('2026-12-23T06:30:00.000000Z', $again->json('data.requests.0.savedOnPhoneAt'));
        $this->ask('siteEngineer', '21', $phone)->assertConflict();
        $this->ask('siteManager', '20', $phone)->assertConflict();

        $late = $this->ask('siteEngineer', '300', ['savedOnPhoneAt' => '2026-12-23T07:00:00.000Z'])->assertCreated();
        $row = $this->request($late, $late->json('data.requestId'));
        $this->assertSame(['waiting-director', null], [$row['status'], $row['overNeedReason']]);
        // Online, a date already past is refused.
        $this->ask('siteEngineer', '1', ['neededBy' => '2026-12-22'])->assertUnprocessable();
    }

    public function test_cancelling(): void
    {
        $id = $this->ask('siteEngineer')->assertCreated()->json('data.requestId');
        $cancel = fn (string $by, int $version, ?string $note = null): TestResponse => $this->as($by)->postJson($this->path("/{$id}/commands:cancel"), ['note' => $note, 'recordVersion' => $version]);
        $cancel('siteManager', 1)->assertForbidden();
        $this->decide('siteManager', $id, 'approve', 1)->assertOk();
        $cancel('siteEngineer', 2)->assertForbidden();
        $cancel('siteManager', 2)->assertUnprocessable();
        $cancelled = $cancel('siteManager', 2, 'The slab was postponed.')->assertOk();
        $this->assertSame('cancelled', $this->request($cancelled, $id)['status']);
        $cancelled->assertJsonPath('data.workItems.0.askedBefore', []);
    }

    public function test_units_must_match_or_be_confirmed_and_only_own_library_items_link(): void
    {
        $brick = (string) Str::uuid();
        $this->libraryItem($brick, 'BR-01', 'm²', [['kind' => 'material', 'name' => 'Cement brick', 'unit' => 'pcs', 'quantity' => 52.5, 'wastePct' => 2.5, 'unitCost' => 3]]);
        $foreign = (string) Str::uuid();
        $this->libraryItem($foreign, 'X-1', 'm2', [['kind' => 'material', 'name' => 'Secret', 'unit' => 'pcs', 'quantity' => 1, 'wastePct' => 0, 'unitCost' => 3]], self::OWNER_COMPANY);
        $link = fn (?string $item, bool $confirmed = false): TestResponse => $this->as('buyer')->putJson($this->path('/boq-link'), ['workItemId' => self::BRICKS, 'rateItemId' => $item, 'unitsConfirmed' => $confirmed]);
        $link($foreign, true)->assertUnprocessable();
        $link($brick)->assertUnprocessable()->assertJsonPath('error.code', 'UNITS_DIFFER');
        // 500 × 52.5 × 1.025
        $link($brick, true)->assertOk()->assertJsonPath('data.workItems.1.materials.0.need', '26906.250');
        DB::table('company_rate_items')->where('id', $brick)->delete();
        $this->as('buyer')->getJson($this->path())->assertOk()->assertJsonPath('data.workItems.1.link', null)->assertJsonPath('data.workItems.1.materials', null);
        $link(null)->assertOk();
        $this->assertDatabaseCount('purchasing_boq_links', 0);
    }

    public function test_bad_values_are_refused(): void
    {
        $line = ['material' => 'Steel bars', 'detail' => null, 'unit' => 'ton', 'quantity' => '1'];
        foreach ([
            ['lines' => []], ['lines' => array_fill(0, 21, $line)], ['lines' => [['quantity' => '0'] + $line]], ['lines' => [['quantity' => '1.2345'] + $line]], ['lines' => [['quantity' => 5] + $line]],
            ['lines' => [['quantity' => '-1'] + $line]], ['lines' => [['material' => ' '] + $line]], ['lines' => [$line + ['price' => 1]]], ['place' => ''], ['neededBy' => '2027-02-30'],
            ['workItemId' => (string) Str::uuid()], ['price' => 5],
        ] as $case) {
            $this->ask('siteEngineer', '1', $case)->assertUnprocessable();
        }
        $this->assertDatabaseCount('purchasing_material_requests', 0);
    }

    public function test_no_other_company_learns_anything_and_nothing_reaches_the_project_activity_log(): void
    {
        $id = $this->ask('siteEngineer')->assertCreated()->json('data.requestId');
        foreach (['owner', 'residentEngineer', 'colleague'] as $outsider) {
            $this->as($outsider)->getJson($this->path())->assertNotFound();
            $this->as($outsider)->getJson($this->path('/library-items'))->assertNotFound();
            $this->ask($outsider)->assertNotFound();
            $this->decide($outsider, $id, 'approve', 1)->assertNotFound();
            $this->as($outsider)->getJson('/api/v1/company/purchasing')->assertNotFound();
        }
        $this->decide('siteManager', $id, 'approve', 1)->assertOk();
        $this->assertDatabaseCount('site_audits', 0);
        foreach (['owner', 'residentEngineer'] as $outsider) {
            $this->assertNotContains('material-request', array_column($this->as($outsider)->getJson('/api/v1/me/notifications')->assertOk()->json('data.items'), 'kind'));
        }
        // The Buyer writes and approves nothing, and does not open the contract, its chat or its claims.
        $this->ask('buyer')->assertForbidden();
        $this->as('buyer')->getJson('/api/v1/contracts/'.self::CONTRACT)->assertNotFound();
        $this->as('buyer')->getJson('/api/v1/contracts/'.self::CONTRACT.'/chat')->assertNotFound();
        $chat = $this->as('siteManager')->getJson('/api/v1/contracts/'.self::CONTRACT.'/chat');
        $this->assertStringNotContainsString('Synthetic buyer', $chat->getContent());
    }

    public function test_the_bell_tells_the_approver_the_writer_and_the_buyer(): void
    {
        $bell = fn (string $who): array => array_values(array_map(static fn (array $item): array => [$item['code'], $item['drawingNumber']],
            array_filter($this->as($who)->getJson('/api/v1/me/notifications')->assertOk()->json('data.items'), static fn (array $item): bool => $item['kind'] === 'material-request')));
        $id = $this->ask('siteEngineer')->assertCreated()->json('data.requestId');
        $this->assertSame([['material-request-waiting', 'MR-001']], $bell('siteManager'));
        $this->assertSame([[], [], []], [$bell('siteEngineer'), $bell('director'), $bell('buyer')]);
        $this->decide('siteManager', $id, 'approve', 1)->assertOk();
        $this->assertSame([], $bell('siteManager'));
        $this->assertSame([['material-request-approved', 'MR-001']], $bell('siteEngineer'));
        $this->assertSame([['material-request-to-buy', 'MR-001']], $bell('buyer'));
    }

    public function test_it_warns_about_material_the_consultant_has_not_approved_but_does_not_block(): void
    {
        $form = fn (?string $decision): array => [
            'id' => (string) Str::uuid(), 'project_id' => self::PROJECT, 'contract_id' => self::CONTRACT, 'form_type' => 'material-submittal', 'form_number' => null,
            'state' => $decision === null ? 'submitted' : 'answered', 'opener_party' => 'contractor', 'content' => json_encode(['items' => [['boqCode' => ' c-06 ']]]),
            'reply' => $decision === null ? null : json_encode(['decision' => $decision]), 'created_by_customer_account_id' => self::PEOPLE['siteManager'][0],
            'created_by_company_id' => self::CONTRACTOR_COMPANY, 'submitted_at' => now(), 'replied_at' => $decision === null ? null : Carbon::now(), 'record_version' => 1,
            'created_at' => now(), 'updated_at' => now(),
        ];
        $status = fn (): string => $this->as('siteManager')->getJson($this->path())->assertOk()->json('data.workItems.0.consultantApproval');
        $this->assertSame('none', $status());
        DB::table('site_forms')->insert($form('rejected'));
        $this->assertSame('refused', $status());
        $id = $this->ask('siteEngineer')->assertCreated()->json('data.requestId');
        $this->decide('siteManager', $id, 'approve', 1)->assertOk();
        DB::table('site_forms')->insert($form(null));
        $this->assertSame('waiting', $status());
        DB::table('site_forms')->insert($form('approved-with-comments'));
        $this->assertSame('approved', $status());
    }
}
