# 문제 해결 메모

## Node 버전이 낮을 때 `vite build` 가 rolldown 네이티브 바인딩 오류로 실패

- **증상:** `Cannot find module '@rolldown/binding-win32-x64-msvc'`
- **원인:** Vite 8(rolldown)은 Node `^20.19.0 || >=22.12.0` 이 필요한데, 낮은 Node(예: 22.11)에서는 npm 이 optional dependency 인 네이티브 바인딩 설치를 건너뜁니다.
- **해결:** 이 프로젝트는 Node 24 를 씁니다(`.nvmrc`, `package.json` 의 `engines`). Node 를 24 로 올린 뒤 `node_modules` 를 지우고 `npm ci` 로 다시 설치하면 해결됩니다.
- 예전에 Node 22.11 에서 쓰던 우회(`optionalDependencies` 로 바인딩 고정)는 Node 24 로 올리며 제거했습니다.
- ESLint 10 도 Node `^22.13.0 || >=24` 가 필요합니다. 낮은 Node 에서 설치하면 npm 이 지원 종료된 ESLint 9 로 내려 설치할 수 있으니 주의합니다.

## `npm audit` 에서 `minimatch` 경고

- **내용:** `minimatch` 의 서비스 거부(DoS) 취약점(GHSA-g3hv-75wg-m249)이 `eslint`, `typescript-eslint` 의존 체인에서 보고됩니다.
- **영향:** 린트 도구(devDependencies)에만 해당하고 배포 코드에는 들어가지 않습니다. `npm audit --omit=dev` 는 0건입니다.
- **조치:** `npm audit fix --force` 는 ESLint 를 9 로 내리라고 제안하므로 쓰지 않습니다. 상위 패키지가 `minimatch` 를 올리면 `npm update` 로 해소합니다.

## `vite.config.ts` 에서 `Cannot find name 'node:url'` (TS 2591)

- **성격:** 에디터(tsserver)에서만 나는 오류. `npm run build` 와 `tsc` 는 통과합니다.
- **원인:** `@types/node` 가 없고, `tsconfig.json` 의 `include` 가 `src` 뿐이라 설정 파일이 타입 검사 대상이 아닙니다.
- **현재 상태:** 의도적으로 그대로 두었습니다.
- **고칠 때:** `npm i -D @types/node` 후 `vite.config.ts` 전용 `tsconfig.node.json` 을 분리하거나, alias 를 `'@': '/src'` 로 바꿔 `node:url` import 를 없앱니다.
