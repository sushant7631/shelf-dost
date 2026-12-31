# Run Shelf Dost Live mode on Nebius AI Cloud

This option runs the vision model on your own **Nebius AI Cloud Serverless AI endpoint** instead of Nebius Token Factory. The Shelf Dost app stays on your computer and sends each shelf photo to that endpoint.

**Status:** these steps follow the official Nebius, NVIDIA and vLLM documentation. They have been tested locally against a mock server only. No endpoint has been created yet.

The endpoint uses Nebius credit for every second it runs. Delete it as soon as you finish.

## 1. Before you start

- A Nebius AI Cloud account with credit on it. See the [promo code guide](https://docs.nebius.com/signup-billing/payments/promo-codes).
- In the console, switch to the **us-central1** project. That region has the NVIDIA RTX PRO 6000.
- Check **Administration → Limits → Quotas** for that region. You need at least one preemptible VM. Some quotas can be zero on a new account.
- Optional: create a budget under **Billing → Budgets** with a low amount. A budget only sends emails. It does not stop anything.

## 2. Create the endpoint

Run this to print the settings. It doesn't contact Nebius.

```
node scripts/ai_cloud_setup.mjs
```

Open the [pre-filled Create endpoint form](https://console.nebius.com/serverless/endpoint/create?image=vllm%2Fvllm-openai%3Av0.31.0&command=vllm%20serve%20nvidia%2FNVIDIA-Nemotron-3.5-Super-VL-120B-A12B-NVFP4%20--served-model-name%20nemotron-3.5-super-vl%20--trust-remote-code%20--tensor-parallel-size%201%20--pipeline-parallel-size%201%20--data-parallel-size%201%20--max-model-len%2016384%20--max-num-seqs%20128%20--speculative_config.method%20mtp%20--speculative_config.num_speculative_tokens%205%20--enable-auto-tool-choice%20--tool-call-parser%20qwen3_coder%20--reasoning-parser%20nemotron_v3%20--host%200.0.0.0%20--port%208000&targetPort=8000&platform=gpu-rtx6000&preset=1gpu-24vcpu-218gb&diskSize=250GiB&preemptible=true&auth=true) and check every field:

| Field | Value |
| --- | --- |
| Name | shelf-dost-nemotron |
| Configuration | Custom |
| Image path | `vllm/vllm-openai:v0.31.0` |
| Ports | 8000 |
| Authentication | Bearer token. Click **Create** in the Token field and copy the token somewhere safe. |
| Computing resources | With GPU, **Preemptible** |
| Platform and preset | NVIDIA RTX PRO 6000, 1 GPU, 24 CPUs, 218 GiB RAM (`1gpu-24vcpu-218gb`) |
| Max price | Create a pricing policy with a max price of US$1.80 per GPU hour. Don't choose "Follows spot price". |
| Container disk | 250 GiB. Don't attach any volumes. |
| Network | Public if it can be selected. Otherwise Private, since the managed `https://` address doesn't need a public IP. |

Entrypoint command:

```
vllm serve nvidia/NVIDIA-Nemotron-3.5-Super-VL-120B-A12B-NVFP4 --served-model-name nemotron-3.5-super-vl --trust-remote-code --tensor-parallel-size 1 --pipeline-parallel-size 1 --data-parallel-size 1 --max-model-len 16384 --max-num-seqs 128 --speculative_config.method mtp --speculative_config.num_speculative_tokens 5 --enable-auto-tool-choice --tool-call-parser qwen3_coder --reasoning-parser nemotron_v3 --host 0.0.0.0 --port 8000
```

This is NVIDIA's [1x RTX Pro 6000 command](https://github.com/NVIDIA-NeMo/Nemotron/blob/main/usage-cookbook/Nemotron-3.5-Super-VL/vllm_cookbook.ipynb), with a clearer model name and the network address added. The model is [NVIDIA-Nemotron-3.5-Super-VL-120B-A12B-NVFP4](https://huggingface.co/nvidia/NVIDIA-Nemotron-3.5-Super-VL-120B-A12B-NVFP4) under the OpenMDW-1.1 licence.

Click **Create endpoint**.

## 3. Connect Shelf Dost

Copy the blank AI Cloud settings file to `.env`:

```
cp docs/ai-cloud.env.template .env
```

Then fill in these two lines:

```
NEBIUS_BASE_URL=https://port8000-<id>.tunnel.applications.us-central1.nebius.cloud
NEBIUS_API_KEY=<token>
```

Copy `NEBIUS_BASE_URL` from **Public endpoints** on the endpoint page. Use the `https://` address, not an IP address. The region in the address matches your project, such as `us-central1`, `eu-south1`, `uk-south2` or `eu-north1`. Never commit `.env`.

You can skip this step and let the command below ask for the address and token. It saves them in `.env` for you.

## 4. Run the session with one command

The console can say Running before the model has finished downloading. The model is about 75 GB, so allow time.

```
node scripts/run_ai_cloud.mjs
```

This command:

1. checks the settings and files on your computer;
2. waits up to 60 minutes for the model to answer;
3. saves one live result in `docs/live-nebius-smoke-report.json`;
4. scores three synthetic shelf images and saves `docs/eval-synthetic-report.json`.

If a step fails, it stops and saves the details in a file ending in `-failed.json`. Either way it reminds you to delete the endpoint. Press Ctrl+C to stop early.

To use the app itself, run `node server.mjs` and choose **Live Nebius AI Cloud**.

Before the session, you can check everything offline with `node scripts/run_ai_cloud.mjs --check`, or practise against a local stand-in with `npm run dry-run` or `node scripts/run_ai_cloud.mjs --rehearsal /tmp/shelf-dost-rehearsal`.

### What each request sends

The photo goes to the endpoint as an image in the chat message, with a request for JSON. For Nemotron, Shelf Dost uses NVIDIA's vision sampling (temperature 0.6, top_p 0.95) and medium reasoning, with up to 6,144 output tokens. Each try can take up to 4 minutes. If a reply is cut off or unreadable, Shelf Dost tries once more with reasoning off.

## 5. Delete the endpoint

Go to **Serverless AI → Endpoints**, open the endpoint's menu and choose **Delete**. Then check **Billing → Usage** to confirm nothing is still running. Clear the token from `.env`.

## Cost guide

| Item | List price |
| --- | --- |
| RTX PRO 6000, regular | US$1.80 per GPU hour |
| RTX PRO 6000, preemptible | from US$0.79 per GPU hour, capped by your max price |
| 250 GiB disk | about US$0.02 per hour |

Prices are from [Nebius Compute pricing](https://docs.nebius.com/compute/resources/pricing) on 28 December 2026. With the US$1.80 cap, two hours uses at most about US$3.65 of credit.

## If it doesn't work

- **The endpoint won't start or the policy is Blocked:** the current spot price is above your max price. Wait, or delete the endpoint.
- **The endpoint stops with Preempted:** start it again. The model downloads again.
- **Out of memory or a startup error in the logs:** delete the endpoint rather than leaving it running.
- **The model takes too long or replies are cut off:** add `NEBIUS_THINKING=off` to `.env` and run the command again.
- **No RTX PRO 6000 capacity in us-central1:** try the eu-south1 or uk-south2 project, which use the `gpu-rtx6000-a` platform. Run `node scripts/ai_cloud_setup.mjs --region eu-south1` or `--region uk-south2` for that region's settings. Or use the smaller backup below.

### Backup: Qwen3-VL-8B on one L40S

This smaller model does not count for the NVIDIA Nemotron bonus. Use the **eu-north1** project and the [pre-filled backup form](https://console.nebius.com/serverless/endpoint/create?image=vllm%2Fvllm-openai%3Av0.31.0&command=vllm%20serve%20Qwen%2FQwen3-VL-8B-Instruct%20--served-model-name%20qwen3-vl-8b%20--max-model-len%2016384%20--host%200.0.0.0%20--port%208000&targetPort=8000&platform=gpu-l40s-a&preset=1gpu-8vcpu-32gb&diskSize=150GiB&preemptible=true&auth=true). Run `node scripts/run_ai_cloud.mjs --qwen`. The narration and captions name Nemotron, so they would need changing.

```
vllm serve Qwen/Qwen3-VL-8B-Instruct --served-model-name qwen3-vl-8b --max-model-len 16384 --host 0.0.0.0 --port 8000
```

## Sources

- [Deploying an LLM with Serverless AI endpoints](https://docs.nebius.com/use-cases/inference/deploy-model)
- [How to create an endpoint](https://docs.nebius.com/serverless/endpoints/create)
- [How to call an endpoint](https://docs.nebius.com/serverless/endpoints/call)
- [Nebius Tunnels address format](https://docs.nebius.com/tunnels/overview)
- [GPU platforms by region](https://docs.nebius.com/compute/virtual-machines/types)
- [Spot pricing and pricing policies](https://docs.nebius.com/signup-billing/pricing-policy)
- [vLLM recipe for Nemotron 3.5 Super VL](https://recipes.vllm.ai/nvidia/NVIDIA-Nemotron-3.5-Super-VL-120B-A12B-NVFP4)
- [Nebius Serverless AI cookbook](https://github.com/nebius/serverless-ai-cookbook), for the console link format and endpoint address format
