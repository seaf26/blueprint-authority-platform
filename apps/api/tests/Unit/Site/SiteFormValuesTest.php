<?php

namespace Tests\Unit\Site;

use App\Modules\Site\Forms\SiteFormCatalogue;
use App\Modules\Site\Forms\SiteFormValues;
use PHPUnit\Framework\TestCase;

final class SiteFormValuesTest extends TestCase
{
    public function test_every_form_definition_is_well_formed(): void
    {
        $forms = SiteFormCatalogue::all();
        $this->assertCount(37, $forms);
        $codes = [];
        foreach ($forms as $type => $form) {
            $this->assertSame($type, $form['type']);
            $this->assertContains($form['opener'], ['contractor', 'consultant']);
            $this->assertContains($form['responder'], [null, 'contractor', 'consultant']);
            $this->assertNotSame($form['opener'], $form['responder']);
            $this->assertFalse($form['closes'] && $form['responder'] === null, $type);
            $this->assertNotSame('', $form['title']['ar']);
            $codes[] = $form['code'];
            foreach (['content', 'reply', 'close'] as $section) {
                $keys = array_column($form['sections'][$section], 'key');
                $this->assertSame(count($keys), count(array_unique($keys)), "$type $section keys");
                foreach ($form['sections'][$section] as $field) {
                    $this->assertNotSame('', $field['label']['en']);
                    $this->assertNotSame('', $field['label']['ar']);
                }
                $this->assertNotNull(SiteFormValues::normalize($form['sections'][$section], []), "$type $section empty");
            }
            $this->assertSame($form['responder'] !== null, $form['sections']['reply'] !== [], "$type reply part");
            $this->assertSame($form['closes'], $form['sections']['close'] !== [], "$type close part");
            foreach ($form['signatures'] as $signature) {
                $this->assertContains($signature['step'], [null, 'content', 'reply', 'close']);
            }
        }
        $this->assertSame(count($codes), count(array_unique($codes)));
    }

    public function test_values_are_checked_and_tidied(): void
    {
        $fields = SiteFormCatalogue::find('inspection-daily-report')['sections']['content'];
        $clean = SiteFormValues::normalize($fields, [
            'reportDate' => '2026-12-09',
            'inspectionTime' => '09:30',
            'discipline' => ['electrical', 'civil'],
            'weather' => 'hot',
            'labour' => ['contractor' => 12, 'skilled' => 4],
            'subcontractors' => [['name' => '  Nile MEP  ', 'count' => 6], ['name' => '', 'count' => null]],
            'inspectionLocation' => ' Block B, level 2 ',
        ]);
        $this->assertNotNull($clean);
        $this->assertSame(['civil', 'electrical'], $clean['discipline']);
        $this->assertSame([['name' => 'Nile MEP', 'count' => 6]], $clean['subcontractors']);
        $this->assertSame('Block B, level 2', $clean['inspectionLocation']);
        $this->assertSame(12, $clean['labour']['contractor']);
        $this->assertNull($clean['labour']['other']);
        $this->assertNull($clean['notesAction']);
        $this->assertSame([], SiteFormValues::missingRequired($fields, $clean));
        $this->assertSame(['reportDate', 'inspectionLocation'], SiteFormValues::missingRequired($fields, SiteFormValues::normalize($fields, []) ?? []));

        $this->assertNull(SiteFormValues::normalize($fields, ['unknown' => 'x']));
        $this->assertNull(SiteFormValues::normalize($fields, ['weather' => 'snow']));
        $this->assertNull(SiteFormValues::normalize($fields, ['reportDate' => '2026-02-30']));
        $this->assertNull(SiteFormValues::normalize($fields, ['inspectionTime' => '25:00']));
        $this->assertNull(SiteFormValues::normalize($fields, ['labour' => ['contractor' => -1]]));
        $this->assertNull(SiteFormValues::normalize($fields, ['subcontractors' => [['name' => 'x', 'extra' => 1]]]));
        $this->assertNull(SiteFormValues::normalize($fields, ['notesAction' => str_repeat('a', 4001)]));
    }

    public function test_checklists_numbers_and_choice_columns(): void
    {
        $reply = SiteFormCatalogue::find('post-concrete-inspection')['sections']['reply'];
        $clean = SiteFormValues::normalize($reply, [
            'checks' => ['tie-holes' => ['result' => 'filled', 'remarks' => null], 'cracks' => ['result' => null, 'remarks' => ' ']],
            'result' => 'accepted',
        ]);
        $this->assertSame(['tie-holes' => ['result' => 'filled', 'remarks' => null]], $clean['checks'] ?? null);
        $this->assertNull(SiteFormValues::normalize($reply, ['checks' => ['tie-holes' => ['result' => 'ok']]]), 'per-item results apply');
        $this->assertNull(SiteFormValues::normalize($reply, ['checks' => ['nope' => ['result' => 'ok']]]));

        $content = SiteFormCatalogue::find('cube-test-report')['sections']['content'];
        $cubes = SiteFormValues::normalize($content, ['slump' => 75.25, 'cubes' => [['cubeNo' => '1', 'length' => 150, 'load' => 812.4]]]);
        $this->assertSame(75.3, $cubes['slump'] ?? null);
        $this->assertSame([['cubeNo' => '1', 'length' => 150.0, 'width' => null, 'height' => null, 'weight' => null, 'load' => 812.4, 'failureType' => null]], $cubes['cubes']);
        $this->assertNull(SiteFormValues::normalize($content, ['cubes' => [['area' => 22500]]]), 'computed columns are never stored');

        $activity = SiteFormCatalogue::find('completed-activity-inspection')['sections']['reply'];
        $this->assertNotNull(SiteFormValues::normalize($activity, ['items' => [['item' => 'Tiles', 'result' => 'ok']]]));
        $this->assertNull(SiteFormValues::normalize($activity, ['items' => [['item' => 'Tiles', 'result' => 'great']]]));
        $permit = SiteFormCatalogue::find('pour-permit')['sections']['reply'];
        $this->assertNull(SiteFormValues::normalize($permit, ['cubes' => 2.5]), 'whole numbers only');
    }

    public function test_boq_item_values_and_the_new_quality_forms(): void
    {
        $content = SiteFormCatalogue::find('casting-report')['sections']['content'];
        $this->assertContains('workItem', array_column($content, 'kind'));
        $id = '0f8fad5b-d9cb-469f-a165-70867728950e';
        $clean = SiteFormValues::normalize($content, ['workItem' => ['id' => strtoupper($id), 'code' => ' 03.01 ']]);
        $this->assertSame(['id' => $id, 'code' => '03.01'], $clean['workItem'] ?? null);
        $this->assertSame([$id], SiteFormValues::workItemIds($content, $clean ?? []));
        $this->assertNull(SiteFormValues::normalize($content, ['workItem' => ['id' => 'not-a-uuid', 'code' => 'x']]));
        $this->assertNull(SiteFormValues::normalize($content, ['workItem' => ['id' => $id, 'code' => 'x', 'qty' => 1]]));
        $this->assertNull(SiteFormValues::normalize($content, ['workItem' => 'free text']));

        $new = ['advice-of-defects', 'coring-request', 'package-handover', 'ceiling-closure', 'pressure-test', 'duct-leakage-test',
            'airflow-test', 'drainage-pipe-checklist', 'electrical-conduits', 'blockwork-checklist', 'survey-checklist', 'hvac-checklist',
            'mortar-cube-test', 'sieve-analysis', 'field-density', 'excavation-permit', 'daily-work-programme', 'scope-change-request'];
        foreach ($new as $type) {
            $this->assertNotNull(SiteFormCatalogue::find($type), $type);
        }
        $defects = SiteFormCatalogue::find('advice-of-defects');
        $this->assertSame(['consultant', 'contractor', true], [$defects['opener'], $defects['responder'], $defects['closes']]);
        $this->assertNull(SiteFormCatalogue::find('daily-work-programme')['responder']);

        $reply = SiteFormCatalogue::find('hvac-checklist')['sections']['reply'];
        $checked = SiteFormValues::normalize($reply, ['checks' => ['duct' => ['result' => 'hold', 'remarks' => 'supports missing']], 'result' => 'rejected']);
        $this->assertSame('hold', $checked['checks']['duct']['result'] ?? null);
        $this->assertNull(SiteFormValues::normalize($reply, ['checks' => ['duct' => ['result' => 'ok', 'remarks' => null]]]));

        $test = SiteFormCatalogue::find('pressure-test')['sections']['content'];
        $lines = SiteFormValues::normalize($test, ['lines' => [['point' => 'P1', 'length' => 12.345, 'pressure' => 10.5, 'passed' => 'yes']], 'testType' => 'hydrostatic']);
        $this->assertSame(12.35, $lines['lines'][0]['length'] ?? null);
        $this->assertNull(SiteFormValues::normalize($test, ['lines' => [['passed' => 'maybe']]]));

        $sieve = SiteFormCatalogue::find('sieve-analysis')['sections']['content'];
        $rows = SiteFormValues::normalize($sieve, ['sieves' => [['sieve' => 'No. 4', 'cumulativeRetained' => 35.0, 'passing' => 65.0]]]);
        $this->assertNull($rows, 'a computed column is never stored');
    }
}
