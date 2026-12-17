import test from "node:test";
import assert from "node:assert/strict";
import { parseFile, detectLanguage } from "../src/parser.js";

test("detects language from extension", () => {
  assert.equal(detectLanguage("a/b.ts"), "TypeScript");
  assert.equal(detectLanguage("Player.cs"), "C#");
  assert.equal(detectLanguage("x.mjs"), "JavaScript");
  assert.equal(detectLanguage("README.md"), "Other");
});

test("parses JS imports, classes, and functions", () => {
  const file = parseFile({
    path: "src/auth.js",
    content: [
      'import { api } from "./api/client.js";',
      'import "./polyfill.js";',
      'const fs = require("node:fs");',
      "export class AuthService {",
      "  async login(email) { return api.post('/login', { email }); }",
      "}",
      "export function requireAuth(handler) { return handler(); }",
      "export const logout = () => {};",
      "// class CommentedOut {} function fake() {}",
    ].join("\n"),
  });
  assert.deepEqual(
    file.imports.map((i) => i.source),
    ["./api/client.js", "./polyfill.js", "node:fs"],
  );
  assert.deepEqual(file.types.map((t) => t.name), ["AuthService"]);
  const names = file.functions.map((f) => f.name);
  assert.ok(names.includes("login"));
  assert.ok(names.includes("requireAuth"));
  assert.ok(names.includes("logout"));
  assert.ok(!names.includes("fake"), "commented-out code is not parsed");
  assert.ok(file.codeLines > 0 && file.lines === 9);
});

test("parses TypeScript interfaces and type aliases", () => {
  const file = parseFile({
    path: "src/models.ts",
    content: "export interface User { id: string }\nexport type Id = string;\n",
  });
  assert.deepEqual(
    file.types.map((t) => `${t.kind}:${t.name}`),
    ["interface:User", "type:Id"],
  );
});

test("parses C# usings, namespace, class, and methods", () => {
  const file = parseFile({
    path: "Assets/PlayerController.cs",
    content: [
      "using System;",
      "using Game.Core;",
      "namespace Game.Player",
      "{",
      "    public class PlayerController : MonoBehaviour",
      "    {",
      "        private void Update() { Move(); }",
      "        public void Move() { }",
      "        public async Task SaveAsync() { }",
      "    }",
      "}",
    ].join("\n"),
  });
  assert.deepEqual(file.imports.map((i) => i.source), ["System", "Game.Core"]);
  assert.deepEqual(file.namespaces, ["Game.Player"]);
  assert.deepEqual(file.types.map((t) => t.name), ["PlayerController"]);
  const names = file.functions.map((f) => f.name);
  assert.ok(names.includes("Update"));
  assert.ok(names.includes("Move"));
  assert.ok(names.includes("SaveAsync"));
});

test("does not treat a C# using-statement as a using-directive", () => {
  const file = parseFile({
    path: "A.cs",
    content: "public class A { public void Run() { using (var x = Open()) { } } }",
  });
  assert.equal(file.imports.length, 0);
});
