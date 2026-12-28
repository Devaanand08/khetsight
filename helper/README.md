# The AI helper

The Ask page works without this: it then answers from the app's own advice only. With it, people can ask in their own words, in many languages.

It is one small Cloudflare Worker. It uses Cloudflare's Workers AI, so no key is stored anywhere.

## Set it up (about 10 minutes, no card needed for the free plan)

1. Make a free account at https://dash.cloudflare.com.
2. Open **Workers & Pages**, choose **Create application**, and create a basic "Hello World" Worker. Name it `khetsight-helper` and press **Deploy**.
3. Open the Worker's **Settings**, find **Bindings**, press **Add** and choose **Workers AI**. Set the variable name to `AI` (capital letters) and save.
4. Press **Edit code**, delete what is there, paste all of `worker.js`, and press **Deploy**.
5. Open the Worker's address (it ends in `workers.dev`). It should say `"ai":"connected"`.
6. Put that address in `web/js/config.js`, between the quotes, then commit and push.

Button names on Cloudflare can change a little.

## What it does

- Accepts questions only from `https://devaanand08.github.io` and from your own computer. If you move the site, change `SITE` in `worker.js`.
- Allows about 8 questions a minute from one visitor.
- Adds the app's own disease advice to the question and tells the model to use it.
- Tells the model never to give spray names or doses. The app also hides any answer that still holds a dose.
- Tries a second model if the first fails. If both fail, or the free daily amount is used up, the app answers from its own advice.

The questions are sent to Cloudflare. The files here do not save them.
