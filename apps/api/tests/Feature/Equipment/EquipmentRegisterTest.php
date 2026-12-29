<?php

namespace Tests\Feature\Equipment;

use App\Modules\Equipment\Mail\EquipmentWarningMail;
use App\Modules\IdentityAccess\Models\CustomerAccount;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Str;
use Illuminate\Testing\TestResponse;

/** Spec 367, owner decisions 23 Dec 2026: the machine list, its papers, who sees them, and the warnings. */
final class EquipmentRegisterTest extends EquipmentTestCase
{
    public function test_the_equipment_manager_keeps_the_list_and_the_company_reads_it(): void
    {
        $machine = $this->addMachine(['code' => 'CR-03', 'name' => 'Mobile crane', 'ownership' => 'rented', 'rentedFrom' => 'Delta Rentals', 'rentEndsOn' => '2027-01-14', 'contractId' => self::CONTRACT, 'status' => 'working']);
        $this->assertSame('Synthetic Tower', $machine['project']);
        $this->assertFalse($machine['blocked']);
        $this->postJson('/api/v1/company/equipment', ['recordVersion' => 0, 'machine' => $this->machine(['code' => 'cr-03'])])
            ->assertStatus(409)->assertJsonPath('error.code', 'DUPLICATE_CODE');
        $this->putJson('/api/v1/company/equipment/'.$machine['id'], ['recordVersion' => 9, 'machine' => $this->machine()])
            ->assertStatus(409)->assertJsonPath('error.code', 'VERSION_CONFLICT');
        $off = $this->putJson('/api/v1/company/equipment/'.$machine['id'], ['recordVersion' => 1, 'machine' => $this->machine(['code' => 'CR-03', 'onList' => false])])->assertOk()->json('data');
        $this->assertFalse($off['onList']);
        $this->assertNull($off['rentedFrom']);

        foreach (['director', 'siteManager', 'siteEngineer'] as $reader) {
            $list = $this->overview($reader)->assertOk()->json('data');
            $this->assertFalse($list['canEdit'], $reader);
            $this->assertSame(['Synthetic manager'], $list['managers']);
            $this->assertCount(1, $list['machines']);
            $this->postJson('/api/v1/company/equipment', ['recordVersion' => 0, 'machine' => $this->machine()])->assertForbidden();
        }
        // Another contractor has its own empty list; the owner and the consultant have none.
        $this->assertSame([], $this->overview('rival')->assertOk()->json('data.machines'));
        $this->putJson('/api/v1/company/equipment/'.$machine['id'], ['recordVersion' => 2, 'machine' => $this->machine()])->assertNotFound();
        foreach (['owner', 'residentEngineer'] as $outsider) {
            $this->overview($outsider)->assertNotFound();
        }
    }

    public function test_the_director_covers_only_while_nobody_is_equipment_manager(): void
    {
        $this->assertFalse($this->overview('director')->json('data.canEdit'));
        DB::table('scoped_access_grants')->where('customer_account_id', $this->accounts['manager'])->update(['effective_until' => now()->subMinute()]);
        $list = $this->overview('director')->json('data');
        $this->assertTrue($list['canEdit']);
        $this->assertSame([], $list['managers']);
        $this->postJson('/api/v1/company/equipment', ['recordVersion' => 0, 'machine' => $this->machine()])->assertOk();
        $this->assertFalse($this->overview('siteManager')->json('data.canEdit'));
        $this->assertFalse($this->overview('manager')->json('data.canEdit'));

        // The administrator covers too, so a company without a contract can start.
        CustomerAccount::query()->whereKey($this->accounts['siteEngineer'])->update(['company_capabilities' => json_encode(['COMPANY_ADMINISTRATOR'], JSON_THROW_ON_ERROR)]);
        $this->assertTrue($this->overview('siteEngineer')->json('data.canEdit'));
        $this->assertTrue($this->overview('siteEngineer')->json('data.canGiveRole'));
    }

    public function test_the_administrator_can_give_the_role_for_the_whole_company(): void
    {
        CustomerAccount::query()->whereKey($this->accounts['director'])->update(['company_capabilities' => json_encode(['COMPANY_ADMINISTRATOR'], JSON_THROW_ON_ERROR)]);
        $this->as('director');
        $options = $this->getJson('/api/v1/company/role-assignment-options')->assertOk()->json('data');
        $company = collect($options['places'])->firstWhere('kind', 'company');
        $this->assertSame(self::CONTRACTOR, $company['company_id']);
        $this->assertContains('contractor-equipment-manager', $company['role_ids']);
        foreach ($options['places'] as $place) {
            $this->assertSame($place['kind'] === 'company', in_array('contractor-equipment-manager', $place['role_ids'], true));
        }
    }

    public function test_an_expired_must_have_paper_blocks_the_machine_and_a_renewal_clears_it(): void
    {
        $machine = $this->addMachine();
        $withPapers = $this->addPaper($machine['id'], ['valid_until' => '2026-12-22'])->assertOk()->json('data');
        $this->assertTrue($withPapers['blocked']);
        $this->assertSame(-1, $withPapers['papers'][0]['daysLeft']);

        // It may not be sent to a project; other changes are fine.
        $this->putJson('/api/v1/company/equipment/'.$machine['id'], ['recordVersion' => 1, 'machine' => $this->machine(['contractId' => self::CONTRACT])])
            ->assertStatus(409)->assertJsonPath('error.code', 'PAPER_EXPIRED');
        $this->putJson('/api/v1/company/equipment/'.$machine['id'], ['recordVersion' => 1, 'machine' => $this->machine(['status' => 'stopped'])])->assertOk();

        $old = $withPapers['papers'][0];
        $renewed = $this->addPaper($machine['id'], ['valid_until' => '2027-12-22', 'replaces_paper_id' => $old['id']])->assertOk()->json('data');
        $this->assertFalse($renewed['blocked']);
        $this->assertCount(1, $renewed['papers']);
        $this->assertSame([['id' => $old['id'], 'validUntil' => '2026-12-22']], $renewed['papers'][0]['oldCopies']);
        $this->get('/api/v1/company/equipment-papers/'.$old['id'].'/content')->assertOk();
        // The same paper cannot be renewed twice, and its last day still counts as valid.
        $this->addPaper($machine['id'], ['replaces_paper_id' => $old['id']])->assertStatus(409);
        $today = $this->addPaper($machine['id'], ['valid_until' => '2026-12-23'])->assertOk()->json('data');
        $this->assertFalse($today['blocked']);
        $this->putJson('/api/v1/company/equipment/'.$machine['id'], ['recordVersion' => 2, 'machine' => $this->machine(['contractId' => self::CONTRACT])])->assertOk();
    }

    public function test_a_paper_that_is_not_must_have_warns_but_never_blocks(): void
    {
        $machine = $this->addMachine();
        $list = $this->addPaper($machine['id'], ['valid_until' => '2026-12-01', 'must_have' => '0'])->assertOk()->json('data');
        $this->assertFalse($list['blocked']);
        $paper = $list['papers'][0];
        $changed = $this->putJson('/api/v1/company/equipment-papers/'.$paper['id'], ['recordVersion' => 1, 'paper' => ['type' => 'inspection', 'title' => null, 'holderName' => null, 'validUntil' => '2026-12-01', 'mustHave' => true]])->assertOk()->json('data');
        $this->assertTrue($changed['blocked']);
        $this->assertSame([], $this->postJson('/api/v1/company/equipment-papers/'.$paper['id'].'/commands:remove', ['recordVersion' => 2])->assertOk()->json('data.papers'));
        $this->get('/api/v1/company/equipment-papers/'.$paper['id'].'/content')->assertNotFound();
    }

    public function test_bad_files_and_fields_are_refused_and_leave_nothing_behind(): void
    {
        $machine = $this->addMachine();
        // A real file, because Laravel's fake one reports its type from the name instead of reading the content.
        $path = (string) tempnam(sys_get_temp_dir(), 'paper');
        file_put_contents($path, '<html><script>alert(1)</script></html>');
        $this->addPaper($machine['id'], [], new UploadedFile($path, 'paper.pdf', 'application/pdf', null, true))->assertUnprocessable();
        @unlink($path);
        $this->addPaper($machine['id'], ['valid_until' => 'soon'])->assertUnprocessable();
        $this->addPaper($machine['id'], ['paper_type' => 'operator-licence'])->assertUnprocessable();
        $this->addPaper((string) Str::uuid())->assertNotFound();
        $this->assertSame(0, DB::table('equipment_papers')->count());
    }

    public function test_the_resident_engineer_sees_a_paper_only_after_share_and_nothing_else(): void
    {
        $machine = $this->addMachine(['ownership' => 'rented', 'rentedFrom' => 'Delta Rentals', 'contractId' => self::CONTRACT]);
        $paper = $this->addPaper($machine['id'])->json('data.papers.0');
        $insurance = collect($this->addPaper($machine['id'], ['paper_type' => 'insurance', 'valid_until' => '2027-06-01'])->json('data.papers'))->firstWhere('type', 'insurance');
        $this->assertFalse($insurance['canShare']);
        $this->assertSame([], $this->shared('residentEngineer')->assertOk()->json('data.machines'));
        $this->get($this->sharedPath($paper['id']))->assertNotFound();

        $this->as('manager');
        $this->share($insurance['id'], true, 1)->assertUnprocessable();
        $this->share($paper['id'], true, 1)->assertOk()->assertJsonPath('data.papers.0.shared', 'yes');

        $seen = $this->shared('residentEngineer')->assertOk();
        $this->assertStringNotContainsString('Delta', (string) $seen->getContent());
        $this->assertSame([['name', 'code', 'papers']], array_map('array_keys', $seen->json('data.machines')));
        $this->assertSame([$paper['id']], array_column($seen->json('data.machines.0.papers'), 'id'));
        $file = $this->get($this->sharedPath($paper['id']))->assertOk();
        $this->assertStringContainsString('machine-paper.pdf', (string) $file->headers->get('Content-Disposition'));
        $this->assertSame([], $this->shared('residentEngineer', self::OTHER_CONTRACT)->json('data.machines'));
        // Nobody else on the project, the owner company included.
        foreach (['owner', 'inspector', 'siteManager', 'rival'] as $other) {
            $this->shared($other)->assertNotFound();
            $this->get($this->sharedPath($paper['id']))->assertNotFound();
        }

        // Renewed: the old copy stays visible until the new one is shared.
        $new = collect($this->addPaper($machine['id'], ['valid_until' => '2028-01-04', 'replaces_paper_id' => $paper['id']])->json('data.papers'))->firstWhere('type', 'inspection');
        $this->assertSame('old', $new['shared']);
        $this->assertSame([$paper['id']], array_column($this->shared('residentEngineer')->json('data.machines.0.papers'), 'id'));
        $this->as('manager');
        $this->share($new['id'], true, 1)->assertOk();
        $this->assertSame([$new['id']], array_column($this->shared('residentEngineer')->json('data.machines.0.papers'), 'id'));

        // Moving the machine to another project ends the sharing for good.
        $this->as('manager');
        $rented = ['ownership' => 'rented', 'rentedFrom' => 'Delta Rentals'];
        $this->putJson('/api/v1/company/equipment/'.$machine['id'], ['recordVersion' => 1, 'machine' => $this->machine($rented + ['contractId' => self::OTHER_CONTRACT])])->assertOk();
        $this->putJson('/api/v1/company/equipment/'.$machine['id'], ['recordVersion' => 2, 'machine' => $this->machine($rented + ['contractId' => self::CONTRACT])])->assertOk();
        $this->assertSame([], $this->shared('residentEngineer')->json('data.machines'));
        $this->assertSame([], $this->shared('residentEngineer', self::OTHER_CONTRACT)->json('data.machines'));
    }

    public function test_the_bell_warns_the_right_people_at_30_7_and_0_days(): void
    {
        $machine = $this->addMachine(['contractId' => self::CONTRACT]);
        $this->addPaper($machine['id'], ['valid_until' => '2027-01-30'])->assertOk();
        $this->assertSame([], $this->bell('manager')); // 38 days left

        Carbon::setTestNow('2026-12-31T09:00:00Z'); // 30 days left
        $items = $this->bell('manager');
        $this->assertCount(1, $items);
        $this->assertSame('equipment-paper-inspection', $items[0]['code']);
        $this->assertSame(30, $items[0]['daysLeft']);
        $this->assertSame('Excavator EX-01', $items[0]['machineLabel']);
        $this->assertNull($items[0]['readAt']);
        $this->postJson('/api/v1/me/notifications/'.$items[0]['id'].'/commands:read', [])->assertOk();
        $this->assertNotNull($this->bell('manager')[0]['readAt']);
        foreach (['siteManager', 'director', 'owner', 'residentEngineer', 'rival'] as $other) {
            $this->assertSame([], $this->bell($other), $other);
        }

        Carbon::setTestNow('2027-01-23T09:00:00Z'); // 7 days left: news again
        $this->assertNull($this->bell('manager')[0]['readAt']);
        $this->assertSame([], $this->bell('siteManager'));
        Carbon::setTestNow('2027-01-30T09:00:00Z'); // the last day: the Site Manager hears too
        $this->assertSame(0, $this->bell('siteManager')[0]['daysLeft']);
        $this->assertSame([], $this->bell('siteEngineer'));
        $this->assertSame([], $this->bell('owner'));

        // Nothing about equipment reaches the project's shared records.
        $this->assertSame(0, DB::table('project_notifications')->count());
    }

    public function test_the_morning_email_counts_new_warnings_once_and_only_for_people_who_asked(): void
    {
        Mail::fake();
        $machine = $this->addMachine(['contractId' => self::CONTRACT]);
        $this->addPaper($machine['id'], ['valid_until' => '2027-01-23'])->assertOk(); // 30 days from 24 December
        $this->addPaper($machine['id'], ['valid_until' => '2026-12-31'])->assertOk(); // 7 days from 24 December
        Carbon::setTestNow('2026-12-24T05:59:00Z');
        $this->wantsEmail('manager');
        $this->wantsEmail('siteManager');
        $this->wantsEmail('owner');
        $this->artisan('equipment:send-paper-warnings')->assertSuccessful();
        Mail::assertNothingQueued(); // 07:59 in Egypt

        Carbon::setTestNow('2026-12-24T06:05:00Z');
        $this->artisan('equipment:send-paper-warnings')->assertSuccessful();
        $this->artisan('equipment:send-paper-warnings')->assertSuccessful();
        Mail::assertQueuedCount(1);
        Mail::assertQueued(EquipmentWarningMail::class, function (EquipmentWarningMail $mail): bool {
            $html = (string) $mail->content()->htmlString;

            return $mail->hasTo($this->users['manager']->email) && $mail->counts === [7 => 1, 30 => 1]
                && ! str_contains($html, 'Excavator') && str_contains($html, 'خلال ٧ أيام') && str_contains($html, '/dashboard/company/equipment');
        });

        Carbon::setTestNow('2026-12-25T06:05:00Z'); // nothing new, so no email
        $this->artisan('equipment:send-paper-warnings')->assertSuccessful();
        Mail::assertQueuedCount(1);
        Carbon::setTestNow('2026-12-31T06:05:00Z'); // the last day of one paper: both people
        $this->artisan('equipment:send-paper-warnings')->assertSuccessful();
        Mail::assertQueuedCount(3);
    }

    public function test_a_paper_added_when_it_is_already_near_its_end_is_in_the_next_morning_email_once(): void
    {
        Mail::fake();
        $machine = $this->addMachine();
        $this->wantsEmail('manager');
        Carbon::setTestNow('2026-12-24T06:05:00Z');
        $this->artisan('equipment:send-paper-warnings')->assertSuccessful(); // nothing yet
        Carbon::setTestNow('2026-12-24T10:00:00Z');
        $this->addPaper($machine['id'], ['valid_until' => '2027-01-08'])->assertOk(); // 15 days left, between two steps
        foreach (['2026-12-24T11:00:00Z' => 0, '2026-12-25T06:05:00Z' => 1, '2026-12-26T06:05:00Z' => 1, '2027-01-01T06:05:00Z' => 2] as $now => $sent) {
            Carbon::setTestNow($now);
            $this->artisan('equipment:send-paper-warnings')->assertSuccessful();
            Mail::assertQueuedCount($sent); // the next morning, then silent until 7 days before
        }
    }

    private function wantsEmail(string $key): void
    {
        DB::table('daily_digest_preferences')->insert([
            'customer_account_id' => $this->accounts[$key], 'enabled' => true, 'record_version' => 1, 'changed_at' => now(), 'created_at' => now(), 'updated_at' => now(),
        ]);
    }

    private function shared(string $key, string $contractId = self::CONTRACT): TestResponse
    {
        $this->as($key);

        return $this->getJson("/api/v1/contracts/{$contractId}/shared-equipment-papers");
    }

    private function sharedPath(string $paperId): string
    {
        return '/api/v1/contracts/'.self::CONTRACT."/shared-equipment-papers/{$paperId}/content";
    }

    private function share(string $paperId, bool $shared, int $version): TestResponse
    {
        return $this->postJson("/api/v1/company/equipment-papers/{$paperId}/commands:share", ['recordVersion' => $version, 'shared' => $shared]);
    }
}
