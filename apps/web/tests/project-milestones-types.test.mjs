// In-memory contract typecheck while the parent thread generates OpenAPI.
// Never rewrites types.ts or the generated schema, and is not a full-app check.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import ts from 'typescript';

const root=fileURLToPath(new URL('../',import.meta.url));
test('milestone components satisfy strict TS with the spec Milestone alias substituted only in memory',()=>{
  const types=path.join(root,'src/components/project-execution/types.ts');
  const contract=ts.createSourceFile('milestone-contract.ts',`type Contract={
    id:string;workspace_id:string;project_id:string;title:string;description:string;
    kind:'checkpoint'|'acceptance';due_date:string;status:'planned'|'active'|'completed'|'cancelled';
    task_ids:string[];deliverable_ids:string[];version:number;completion_note:string;completed_at:string|null;
    created_at:string;updated_at:string;can_complete:boolean;blockers:string[];needs_recheck:boolean;
    overdue:boolean;outside_project_deadline:boolean;
  };`,ts.ScriptTarget.Latest,true);
  const source=ts.createSourceFile(types,readFileSync(types,'utf8'),ts.ScriptTarget.Latest,true);
  const alias=contract.statements[0].type;
  const declaration=source.statements.find(statement=>ts.isTypeAliasDeclaration(statement)&&statement.name.text==='Milestone');
  assert.ok(declaration,'shared Milestone alias must exist');
  const replacement=source.text.slice(0,declaration.type.pos)+' '+ts.createPrinter().printNode(ts.EmitHint.Unspecified,alias,contract)+source.text.slice(declaration.type.end);
  const config=ts.readConfigFile(path.join(root,'tsconfig.json'),ts.sys.readFile);
  assert.equal(config.error,undefined);
  const parsed=ts.parseJsonConfigFileContent(config.config,ts.sys,root);
  const options={...parsed.options,incremental:false,noEmit:true};
  const host=ts.createCompilerHost(options),getSourceFile=host.getSourceFile.bind(host);
  host.getSourceFile=(filename,languageVersion,...rest)=>path.resolve(filename)===path.resolve(types)?ts.createSourceFile(filename,replacement,languageVersion,true):getSourceFile(filename,languageVersion,...rest);
  const program=ts.createProgram(['milestones.tsx','milestone-editor.tsx'].map(name=>path.join(root,'src/components/project-execution',name)),options,host);
  const diagnostics=ts.getPreEmitDiagnostics(program);
  assert.equal(diagnostics.length,0,ts.formatDiagnosticsWithColorAndContext(diagnostics,{getCanonicalFileName:file=>file,getCurrentDirectory:()=>root,getNewLine:()=> '\n'}));
});
