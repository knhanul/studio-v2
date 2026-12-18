import test from 'node:test'
import assert from 'node:assert/strict'
import ts from 'typescript'
import path from 'node:path'
import fs from 'node:fs'

// Use the Windows case-insensitive lookup rules even on a Linux build server.
test('Windows TypeScript resolves UI components and model helpers separately',()=>{
  const root=process.cwd()
  const src=path.resolve(root,'src')
  const files=fs.readdirSync(src,{recursive:true}).map(name=>path.join(src,name))
  const key=f=>path.resolve(f).toLowerCase()
  const lookup=new Map(files.map(f=>[key(f),f]))
  assert.equal(lookup.size,files.length,'Duplicate Windows paths')
  const {options,fileNames}=ts.parseJsonConfigFileContent(ts.readConfigFile('tsconfig.json',ts.sys.readFile).config,ts.sys,root)
  const host=ts.createCompilerHost(options,true)
  const original=host.getSourceFile.bind(host)
  const actual=f=>lookup.get(key(f))??f
  host.useCaseSensitiveFileNames=()=>false
  host.getCanonicalFileName=f=>f.toLowerCase()
  host.fileExists=f=>ts.sys.fileExists(actual(f))
  host.readFile=f=>ts.sys.readFile(actual(f))
  host.getSourceFile=(name,...args)=>{
    if(actual(name)===name)return original(name,...args)
    const text=host.readFile(name)
    return text===undefined?undefined:ts.createSourceFile(name,text,args[0],true)
  }
  const program=ts.createProgram(fileNames,options,host)
  const errors=ts.getPreEmitDiagnostics(program)
  assert.equal(errors.length,0,ts.formatDiagnostics(errors,host))
  const stems=files.filter(f=>/\.tsx?$/.test(f)).map(f=>key(f).replace(/\.tsx?$/,''))
  assert.equal(new Set(stems).size,stems.length,'Ambiguous TS/TSX basenames')
})
