# App
SPA Application

# Folder Structure
- App.Server/api/ (API Endpoints)
- App.Server/dto/shared/ (DTO objects shared with App.Web)
- App.Server/dto/ (DTO objects used by App.Server only)
- App.Server/util/ (Base functionality like app version and access to db and storage)
- App.Web/public/ (Static content)
- App.Web/src/page (Pages with a route path)

# SectorKey
- Global/Type/<type>/ (Global scope Dto like system status) - Not implemented!
- Global/Storage/<path> (Global scope File like system status) - Not implemented!
- Domain/<domain>/Global/Type/<type>/ (Domain scope Dto like User, Project, Session)
- Domain/<domain>/Global/Storage/<path> (Domain scope File for example favicon.ico) - Not used yet!
- Domain/<domain>/Project/<project>/Type/<type>/ (Project scope Dto)
- Domain/<domain>/Project/<project>/Storage/<path> (Project scope File)

Note: Flag IsProject if true, access with sign-in and a selected project only.

# GridPlane
![GridPlane](GridPlane.png)

# Tech Stack
App.Server
- TypeScript
- Vercel Serverless Functions

App.Web
- TypeScript
- React
- Vite (Build)

# Vercel
Develop locally with Vercel connection to storage and db.
```
cd App.Server
vercel login # Local dev to access blob and MongoDb
vercel env pull # Creates file .env.local with credential for blob and MongoDB. And creates folder ../.vercel
```

# VS Code
Follwing files are used to make it run in VS Code
- launch.json
- tasks.json
- vite.config.ts (Proxy section only)

# Links
- https://claude.ai/code (AI)
- https://github.com/steinertech/App2 (Repo)
- https://vercel.com/ (Hosting)
- https://app2-9a9d-three.vercel.app (App)
- https://app3-web.vercel.app (App)
- https://vscode.dev/ (Editor)

# TODO
- Folder App.Server/util [Done]
- Folder App.Web/src/page/ [Done]
- SectorKey find all "Domain" [Done]
- CORS util-main.ts corsHeaders
