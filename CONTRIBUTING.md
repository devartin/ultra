# Contributing

Bug reports, ideas and pull requests are welcome.

## Reporting a problem

[Open an issue](https://github.com/devartin/ultra/issues/new/choose) with your system, how much memory it has, the model you used and what happened. The message shown in **Activity** helps the most.

## Changing the code

1. Follow the [build guide](docs/BUILD.md) to run Ultra from source.
2. Keep each pull request to one change.
3. Run `npm test` and `npm run build`. If you touched an engine or the interface, run `npm run smoke` too.
4. Format with `npx prettier --write`.

## Design

- Surfaces stay neutral grey, so they never tint someone's work.
- Each studio has one flat colour. Use it for the prompt bar and little else.
- Motion shows something real, such as progress or where an item went. It stops when the system asks for reduced motion.
- Write the way you would explain it to a friend. Say what happened and what to do next.
