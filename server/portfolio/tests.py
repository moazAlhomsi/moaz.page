import json

from django.test import SimpleTestCase, override_settings


class PageTests(SimpleTestCase):
    def test_home_renders_shell_and_seo(self):
        res = self.client.get("/")
        self.assertEqual(res.status_code, 200)
        html = res.content.decode()
        self.assertIn('rel="canonical" href="https://moaz.page"', html)
        self.assertIn("Moaz Al Homsi", html)
        self.assertIn('id="root"', html)
        self.assertIn("application/ld+json", html)

    def test_projects_and_analysis_render(self):
        for path in ["/projects", "/analysis", "/analysis/btc", "/analysis/studies", "/projects/d-labz"]:
            with self.subTest(path=path):
                res = self.client.get(path)
                self.assertEqual(res.status_code, 200)
                self.assertIn("/static/dist/", res.content.decode())

    @override_settings(DEBUG=False, SECURE_SSL_REDIRECT=False)
    def test_unknown_path_serves_shell_with_404(self):
        res = self.client.get("/nope")
        self.assertEqual(res.status_code, 404)
        html = res.content.decode()
        self.assertIn('id="root"', html)
        self.assertIn("Page not found", html)

    def test_csp_nonce_matches_header(self):
        res = self.client.get("/")
        html = res.content.decode()
        csp = res.headers["Content-Security-Policy"]
        self.assertIn("script-src 'self' 'nonce-", csp)
        nonce = csp.split("'nonce-")[1].split("'")[0]
        self.assertIn(f'nonce="{nonce}"', html)
        self.assertIn("frame-ancestors 'none'", csp)

    def test_robots_and_sitemap(self):
        robots = self.client.get("/robots.txt")
        self.assertEqual(robots.status_code, 200)
        self.assertIn("Sitemap: https://moaz.page/sitemap.xml", robots.content.decode())
        sitemap = self.client.get("/sitemap.xml")
        self.assertEqual(sitemap.status_code, 200)
        body = sitemap.content.decode()
        self.assertIn("<loc>https://moaz.page/analysis</loc>", body)


class ApiTests(SimpleTestCase):
    def test_health_reports_artifacts(self):
        res = self.client.get("/api/health/")
        self.assertEqual(res.status_code, 200)
        data = json.loads(res.content)
        self.assertEqual(data["status"], "ok")
        self.assertTrue(all(data["artifacts"].values()))

    def test_eurusd_artifact_shape(self):
        res = self.client.get("/api/analysis/eurusd/")
        self.assertEqual(res.status_code, 200)
        data = json.loads(res.content)
        self.assertIn("fixed_split", data)
        self.assertEqual(data["methodology"]["split"]["test_months"], 49)
        self.assertGreater(len(data["fixed_split"]["table"]), 2)
        etag = res.headers["ETag"]
        cached = self.client.get("/api/analysis/eurusd/", HTTP_IF_NONE_MATCH=etag)
        self.assertEqual(cached.status_code, 304)

    def test_btc_artifact_shape(self):
        res = self.client.get("/api/analysis/btc/")
        self.assertEqual(res.status_code, 200)
        data = json.loads(res.content)
        self.assertEqual(set(data["metrics"]), {"24h", "7d", "30d"})
        self.assertIn("ttm_finetuned", data["metrics"]["30d"])
        fan = data["fan"]["30d"]
        self.assertEqual(len(fan["dates"]), 30)
        for band in ("p10", "p25", "p50", "p75", "p90"):
            self.assertEqual(len(fan[band]), len(fan["dates"]))

    def test_studies(self):
        for slug in ["churn", "granger", "causal_impact"]:
            with self.subTest(slug=slug):
                res = self.client.get(f"/api/analysis/studies/{slug}/")
                self.assertEqual(res.status_code, 200)
                self.assertEqual(json.loads(res.content)["study"], slug)
        self.assertEqual(self.client.get("/api/analysis/studies/nope/").status_code, 404)

    def test_csp_allows_the_embedded_research_apps(self):
        res = self.client.get("/")
        csp = res.headers["Content-Security-Policy"]
        self.assertIn("frame-src https://*.herokuapp.com", csp)
        self.assertIn("frame-ancestors 'none'", csp)

    def test_manifest_lists_every_artifact(self):
        res = self.client.get("/api/analysis/manifest/")
        self.assertEqual(res.status_code, 200)
        ids = {row["id"] for row in json.loads(res.content)["artifacts"]}
        self.assertEqual(ids, {"eurusd", "btc", "churn", "granger", "causal_impact"})
