<?php

namespace Tests\Feature\Foundation;

use Illuminate\Support\Facades\Route;
use Tests\TestCase;

final class ApiRouteOpenApiInventoryTest extends TestCase
{
    public function test_committed_public_api_inventory_matches_laravel_routes(): void
    {
        self::assertSame($this->publicApiRoutes(), $this->committedInventory());
    }

    public function test_unverified_tender_email_reply_ingress_is_not_a_public_api_route_or_openapi_operation(): void
    {
        $uri = 'api/v1/tender-clarification-email-replies';
        $routes = $this->publicApiRoutes();
        $inventory = $this->committedInventory();
        $contractsRoot = dirname(base_path(), 2).'/contracts/openapi';

        self::assertFalse(collect($routes)->contains(fn (array $route): bool => $route['uri'] === $uri));
        self::assertFalse(collect($inventory)->contains(fn (array $route): bool => $route['uri'] === $uri));
        self::assertStringNotContainsString($uri, (string) file_get_contents($contractsRoot.'/phases/tender.yaml'));
        self::assertStringNotContainsString($uri, (string) file_get_contents($contractsRoot.'/v1.yaml'));
    }

    public function test_deferred_price_review_and_award_have_no_active_tender_routes(): void
    {
        $tenderRoutes = collect($this->publicApiRoutes())
            ->filter(fn (array $route): bool => str_starts_with($route['uri'], 'api/v1/tenders/'));
        $deferredRoute = $tenderRoutes->first(fn (array $route): bool => preg_match('/(?:^|[\/.\-_])(?:prices?|financial|recommendations?|award|loa)(?:$|[\/.\-_])/i', $route['uri'].' '.$route['name']) === 1);

        self::assertNull($deferredRoute, 'Deferred price review, recommendation, award, and LOA must not have an active Tender route.');

        $tenderOpenApi = (string) file_get_contents(dirname(base_path(), 2).'/contracts/openapi/phases/tender.yaml');
        self::assertDoesNotMatchRegularExpression('/^\s{2}\/api\/v1\/tenders\/[^\n]*(?:^|[\/{._:-])(?:prices?|financial|recommendations?|award|loa)(?:$|[}\/. _:-])/mi', $tenderOpenApi);
    }

    public function test_tender_and_site_review_operations_are_present_in_openapi(): void
    {
        $contractsRoot = dirname(base_path(), 2).'/contracts/openapi/phases';
        $operations = [
            'tender.yaml' => [
                '/api/v1/tenders/{tenderId}/evaluation-configurations' => ['post', 'configureTenderEvaluation'],
                '/api/v1/tenders/{tenderId}/evaluation-configurations/commands:amend' => ['post', 'amendTenderEvaluationCriteria'],
                '/api/v1/tenders/{tenderId}/bid-revisions' => ['post', 'reviseSealedTenderBid'],
                '/api/v1/tenders/{tenderId}/commands:extend-deadline' => ['post', 'extendTenderBidDeadline'],
                '/api/v1/tenders/{tenderId}/bids/{bidId}/committee-clarifications' => ['post', 'createTenderCommitteeClarificationRequest'],
                '/api/v1/tenders/{tenderId}/technical-review' => ['get', 'readTenderTechnicalAssessmentWorkspace'],
                '/api/v1/tenders/{tenderId}/bids/{bidId}/technical-assessments' => ['post', 'recordTenderTechnicalAssessment'],
                '/api/v1/tenders/{tenderId}/bids/{bidId}/team-members/{memberId}/cv' => ['get', 'downloadTenderBidTeamCv'],
                '/api/v1/tenders/{tenderId}/bids/{bidId}/technical-document' => ['get', 'downloadTenderTechnicalBidDocument'],
                '/api/v1/tenders/{tenderId}/committee-clarifications/{requestId}/responses' => ['post', 'submitTenderCommitteeClarificationResponse'],
                '/api/v1/tenders/{tenderId}/committee-clarifications/mine' => ['get', 'listMyTenderCommitteeClarifications'],
                '/api/v1/tenders/{tenderId}/committee-clarifications/history' => ['get', 'readTenderCommitteeClarificationHistory'],
            ],
            'site.yaml' => [
                '/contracts/{contractId}/site/team-changes' => [['get', 'listSiteTeamChanges'], ['post', 'requestSiteTeamMemberChange']],
                '/contracts/{contractId}/site/team-changes/{changeId}/cv' => ['get', 'downloadSiteTeamMemberCv'],
                '/contracts/{contractId}/site/team-members/{memberId}/cv' => ['post', 'uploadSiteTeamMemberCv'],
                '/site/team-changes/{changeId}/commands:review' => ['post', 'reviewSiteTeamMemberChange'],
                '/contracts/{contractId}/site/team-members/{memberId}/commands:commence' => ['post', 'recordSiteTeamMemberCommencement'],
            ],
        ];

        foreach ($operations as $file => $paths) {
            $document = (string) file_get_contents($contractsRoot.'/'.$file);

            foreach ($paths as $path => $pathOperations) {
                $pathOperations = isset($pathOperations[0]) && is_array($pathOperations[0]) ? $pathOperations : [$pathOperations];
                foreach ($pathOperations as [$method, $operationId]) {
                    self::assertStringContainsString($path.':', $document, "Missing OpenAPI path {$path} in {$file}.");
                    self::assertStringContainsString($method.':', $document, "Missing {$method} operation for {$path} in {$file}.");
                    self::assertStringContainsString('operationId: '.$operationId, $document, "Missing OpenAPI operation {$operationId}.");
                }
            }
        }
    }

    /** @return list<array{method: string, uri: string, name: string}> */
    private function publicApiRoutes(): array
    {
        $routes = [];
        foreach (Route::getRoutes()->getRoutes() as $route) {
            $uri = $route->uri();
            if (! str_starts_with($uri, 'api/v1/') || preg_match('#(^|/)(oauth|bff|storage)(/|$)#', $uri) === 1) {
                continue;
            }
            foreach ($route->methods() as $method) {
                if (! in_array($method, ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'], true)) {
                    continue;
                }
                $routes[] = ['method' => $method, 'uri' => $uri, 'name' => $route->getName() ?? 'unnamed'];
            }
        }
        usort($routes, static fn (array $left, array $right): int => strcmp($left['method'], $right['method']) ?: strcmp($left['uri'], $right['uri']));

        return $routes;
    }

    /** @return list<array{method: string, uri: string, name: string}> */
    private function committedInventory(): array
    {
        $path = dirname(base_path(), 2).'/contracts/fixtures/api-route-inventory.fixture.json';
        $decoded = json_decode((string) file_get_contents($path), true, 512, JSON_THROW_ON_ERROR);

        return $decoded['routes'];
    }
}
