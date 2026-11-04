# 문제 해결 메모

## Node 22.11 에서 `vite build` 가 rolldown 네이티브 바인딩 오류로 실패

- **증상:** `Cannot find module '@rolldown/binding-win32-x64-msvc'`
- **원인:** Vite 8(rolldown)은 Node `^20.19.0 || >=22.12.0` 이 필요한데, 낮은 Node 에서는 npm 이 optional dependency 인 네이티브 바인딩 설치를 건너뜁니다.
- **현재 조치:** `package.json` 의 `optionalDependencies` 에 `@rolldown/binding-win32-x64-msvc` 를 고정해 두었고, `engines` 로 요구 버전을 명시했습니다. Node 버전 경고는 계속 나옵니다.
- **근본 해결:** Node 를 22.12 이상으로 올리면 경고와 우회가 모두 필요 없어집니다. 올린 뒤에는 `optionalDependencies` 항목을 지워도 됩니다.
- Windows 가 아닌 환경에서는 해당 optional 패키지를 자동으로 건너뜁니다.

## `vite.config.ts` 에서 `Cannot find name 'node:url'` (TS 2591)

- **성격:** 에디터(tsserver)에서만 나는 오류. `npm run build` 와 `tsc` 는 통과합니다.
- **원인:** `@types/node` 가 없고, `tsconfig.json` 의 `include` 가 `src` 뿐이라 설정 파일이 타입 검사 대상이 아닙니다.
- **현재 상태:** 의도적으로 그대로 두었습니다.
- **고칠 때:** `npm i -D @types/node` 후 `vite.config.ts` 전용 `tsconfig.node.json` 을 분리하거나, alias 를 `'@': '/src'` 로 바꿔 `node:url` import 를 없앱니다.
