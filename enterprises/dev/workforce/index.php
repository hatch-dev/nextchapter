<?php
/**
 * DEV COPY, SIXTH DOOR (16 Dec 2026) — /apps/enterprises/dev/workforce IS AI-Ready Workforce.
 *
 * Nothing else lives in this folder. The page is rendered by the dev install next door
 * (../innovation-pipeline/index.php) with Workforce pinned instead of the Pipeline, so every dev address runs ONE
 * copy of the code on ONE database (the install's .env) and shares one sign-in. <base href> points at that
 * install, which is where every script, stylesheet and api/ request goes. Same arrangement as ../culture/.
 *
 * The door's folder and the program's catalogue slug are both `workforce`; its id is `workforce-readiness`
 * (the id the catalogued placeholder had). $DEV_DOORS in the install's index.php maps the slug to this folder.
 *
 * The browser-only review build the client delivered is ../workforce-prototype/; the program was ported from it
 * by tools/port-ai-workforce.js.
 */
declare(strict_types=1);

const DEV_DOOR_PIN = ['role' => 'enterprises', 'module' => 'workforce'];

require dirname(__DIR__) . '/innovation-pipeline/index.php';
