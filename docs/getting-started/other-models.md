# Other Reading Models

ra-atr can also read with models that others have made. They need a server with OpenAI's API, such as vLLM, llama.cpp or
Ollama.

For print you rarely need one. On our test pages [Nemotron](server.md#nemotron-for-print) got 98.8 % of the words right and
the best of these models 99.6 %, but Nemotron took a second for a page and they took six to forty. Another model is worth it
if you have one running already, or if you cannot run vLLM. llama.cpp and Ollama also run on a Mac, on Windows, and without a
graphics card.

!!! warning "Not for old handwriting"

    None of them could read a page of Swedish court records from 1689. Some wrote nonsense. Others wrote fluent Swedish that
    is not on the page, and that is harder to notice. Take [Swemotron-HTR](server.md) for handwriting.

## Which one

We read two printed pages in English with each of these, a journal article and a page with a large table. They run on
vLLM 0.34.0.

| Model | Download | Licence | Words right | Shows where |
|---|---|---|---|---|
| [`lightonai/LightOnOCR-3-1B`](https://huggingface.co/lightonai/LightOnOCR-3-1B) | 2.0 GB | Apache 2.0 | 99.5 % | Yes |
| [`nvidia/NVIDIA-Nemotron-Parse-2.0`](https://huggingface.co/nvidia/NVIDIA-Nemotron-Parse-2.0) | 3.6 GB | OpenMDW 1.1 | 99.5 % | Yes |
| [`dots-studio/dots.mocr`](https://huggingface.co/dots-studio/dots.mocr) | 6.1 GB | MIT | 99.5 % | Yes |
| [`baidu/Unlimited-OCR-2`](https://huggingface.co/baidu/Unlimited-OCR-2) | 6.7 GB | MIT | 99.4 % | Yes |
| [`ibm-granite/granite-docling-258M`](https://huggingface.co/ibm-granite/granite-docling-258M) | 0.5 GB | Apache 2.0 | 99.4 % | Yes |
| [`datalab-to/surya-ocr-2.5`](https://huggingface.co/datalab-to/surya-ocr-2.5) | 1.4 GB | OpenRAIL, limited | 99.6 % | Yes |
| [`datalab-to/chandra-ocr-2`](https://huggingface.co/datalab-to/chandra-ocr-2) | 10.6 GB | OpenRAIL, limited | 99.4 % | Yes |
| [`Qwen/Qwen3.5-4B`](https://huggingface.co/Qwen/Qwen3.5-4B) | 9.3 GB | Apache 2.0 | 99.6 % | [If asked](#ask-for-regions) |
| [`lightonai/LightOnOCR-2-1B`](https://huggingface.co/lightonai/LightOnOCR-2-1B) | 2.0 GB | Apache 2.0 | 99.5 % | No |
| [`zai-org/GLM-OCR`](https://huggingface.co/zai-org/GLM-OCR) | 2.7 GB | MIT | 94.9 % | No |
| [`allenai/olmOCR-2-7B-1025-FP8`](https://huggingface.co/allenai/olmOCR-2-7B-1025-FP8) | 10.1 GB | Apache 2.0 | 94.8 % | No |
| [`deepseek-ai/DeepSeek-OCR-2`](https://huggingface.co/deepseek-ai/DeepSeek-OCR-2) | 6.8 GB | Apache 2.0 | 91.2 % | Yes |

- **LightOnOCR-3-1B** is a good first choice: small, free to use, and the quickest of them here.
- **Shows where** means that ra-atr can draw the model's regions on the picture. Otherwise the text stands beside a picture
  without boxes. None of them says where each word is.
- **OpenRAIL, limited:** free for research, personal use and small companies. Others need a licence from the makers.
- **The last three** leave out what stands at the head and foot of a page, and DeepSeek-OCR-2 the footnotes too.

Two others are not in the table. The first `baidu/Unlimited-OCR` filled a page with text that is not there, and
`openbmb/MiniCPM-OCR-1.0` does not start with vLLM 0.34.0. ra-atr has a MiniCPM-OCR of its own that
[reads in the browser](webgpu.md).

## Start it

=== "vLLM"

    On Linux with an NVIDIA card. vLLM downloads the model itself:

    ``` bash
    docker run --gpus all --shm-size 4g -p 8000:8000 \
      -v ra-atr-vllm:/cache -e HOME=/cache -e VLLM_NO_USAGE_STATS=1 \
      vllm/vllm-openai:v0.34.0 lightonai/LightOnOCR-3-1B \
      --api-key choose-a-key --allowed-origins '["https://ra-atr.example.com"]' \
      --max-model-len 16384
    ```

    Put in your key and ra-atr's address, as in [the guide for Swemotron-HTR](server.md#2-start-vllm). It was ready after
    four minutes. The address to connect is `http://localhost:8000`.

    Some models want other options:

    - **Nemotron-Parse-2.0, DeepSeek-OCR-2 and granite-docling** go without `--max-model-len`. They end at 9,000 or 8,192
      tokens by themselves, and vLLM does not start if it is asked for more.
    - **Nemotron-Parse-2.0** needs `--trust-remote-code --dtype bfloat16`, and **dots.mocr** `--trust-remote-code`. vLLM then
      runs code from the model's repository, so do that only if you trust its makers.

=== "llama.cpp"

    [Install llama.cpp](https://github.com/ggml-org/llama.cpp/blob/master/docs/install.md), and then:

    ``` bash
    llama-server -hf ggml-org/LightOnOCR-2-1B-GGUF
    ```

    It downloads the model itself. The address to connect is `http://localhost:8080`.

    - With `-hf datalab-to/surya-ocr-2.5-gguf` you get Surya, which also shows where the text stands.
    - A page took 13 seconds on a graphics card, and 70 seconds on eight threads of a processor. The first half of that shows
      nothing yet.
    - It answers this computer alone, and there every web page that you open. With `--api-key` it wants a key. For others on
      the network add `--host 0.0.0.0`, and a key with it.

=== "Ollama"

    [Install Ollama](https://ollama.com/download), and then:

    ``` bash
    ollama pull glm-ocr
    ```

    The address to connect is `http://localhost:11434`. The first page can take minutes: Ollama loads the model when it is
    first asked.

    Ollama lets ra-atr in if you have opened it at `localhost`, and the desktop app on Linux and macOS. For any other address
    set `OLLAMA_ORIGINS` before Ollama starts, as [its documentation](https://docs.ollama.com/faq) describes:

    | You use | Set `OLLAMA_ORIGINS` to |
    |---|---|
    | ra-atr on a website | The website's address, such as `https://ra-atr.example.com` |
    | The desktop app on Windows | `http://tauri.localhost` |

Then connect it as [any server](server.md#4-connect-ra-atr). If it has several models, choose one under **Model**.

## Change the prompt

Many models read well only if they are asked in the words that they were trained with. ra-atr knows those words for most
models in the table, and asks every other model in words of its own, for the page as Markdown.

Under "Read with", **Prompt** shows what the model is asked. You can write your own there; look at the model's page on Hugging
Face for what its makers recommend. If you leave it empty, the model gets the picture alone. ra-atr keeps your prompt in this
browser, for this model.

![The window Read with, connected to a server. Below the name of the model, the prompt it is asked with: grounding](../images/prompt.webp){ width="712" height="640" loading=lazy }
/// caption
LightOnOCR-3 is asked with a single word
///

To try other words on a page that has been read, press the arrow beside **Read again** and choose **Read with another
prompt**. The page gets another text and keeps the one it had, so you can
[compare the two](../guide/compare.md). In the list of its texts, each says what the model was asked, if
that was not the usual prompt. Press that line to see all of it.

Your prompt is for pages and regions. If you have a region read [as a table](../guide/tables.md), ra-atr asks most models
in words made for tables instead.

![The window Read with another prompt. In the field, the usual prompt with a sentence added at its end: Leave out the page's number. Below it the button Use the usual prompt, the switch Ask for regions, and the button Read with Qwen3.5-9B](../images/ask-regions-prompt.webp){ width="712" height="509" loading=lazy }
/// caption
The usual prompt, with one sentence more
///

## Ask for regions

Of a model that ra-atr does not know, you get the text alone, beside a picture without boxes.

Turn on **Ask for regions** below the model's name, or press **Read again with regions** beside a page that it has read.
ra-atr then asks for every heading, paragraph and table with its place, and draws them on the page as it does for other
models.

![A printed page with four boxes drawn on it, a table, two paragraphs and a heading, and beside it the same four regions with their text](../images/ask-regions.webp){ width="1080" height="680" loading=lazy }
/// caption
Qwen3.5-9B, asked for regions. On this page every box sits where it should
///

How good the boxes are depends on the model. We had three general models read 33 printed pages from
[olmOCR-bench](https://huggingface.co/datasets/allenai/olmOCR-bench), for which it is known where each word stands. Nemotron
is there to compare with:

| Model | Download | Licence | Words right | Pages with the right boxes |
|---|---|---|---|---|
| [Nemotron](server.md#nemotron-for-print) | 2.7 GB | OpenMDW 1.1 | 99 % | All 33 |
| [`Qwen/Qwen3.5-9B`](https://huggingface.co/Qwen/Qwen3.5-9B) | 19.3 GB | Apache 2.0 | 99 % | 22 to 24 |
| [`meta-models/Muse-Glimmer-1.5-30B`](https://huggingface.co/meta-models/Muse-Glimmer-1.5-30B) | 59.6 GB | Apache 2.0 | 99 % | 21 |
| [`Qwen/Qwen3.5-4B`](https://huggingface.co/Qwen/Qwen3.5-4B) | 9.3 GB | Apache 2.0 | 98 % | 12 to 13 |

**Words right** is what a model got on the middle one of the pages. The boxes of a page count as right where at least nine
words in ten stand inside the box that the model gave for them. The two Qwen models read all pages twice.

- **Look at the boxes before you rely on them.** On the other pages some of them lie beside their text. ra-atr
  looks where the ink is, and says above the text if the boxes seem to miss it. In our trial it noticed four in five of the
  pages that went badly wrong, and half of all with misplaced boxes. You can move a box, or draw one yourself.
- **It takes about twice as long** as the text alone, and on some pages more than five times.
- **Some models think before they write**, and vLLM has to know how they mark it. Muse Glimmer needs
  `--reasoning-parser muse_glimmer`, or its thoughts stand in the text.

??? note "What ra-atr asks for"

    These words follow the prompt:

    ``` text
    Answer with JSON and nothing else: an object with "regions", a list with one object for each part of the page that stands by itself, such as a heading, a paragraph, a table, or a note in the margin. Each object has, in this order:
    - "kind": one of Title, Section-header, Text, List-item, Table, Caption, Footnote, Page-header, Page-footer, Formula, Picture
    - "box": where it stands, as [left, top, right, bottom] in whole numbers from 0 to 1000, where 1000 is the whole width or height of the picture
    - "lines": its text, a list with one string for each line on the page. A Table has "rows" instead: a list of its rows, each a list with one string for each cell
    ```

    A JSON schema goes with them, as `response_format` in OpenAI's API. vLLM 0.34.0 and llama.cpp hold the model to it:

    ``` json
    {
      "type": "object",
      "properties": {
        "regions": {
          "type": "array",
          "items": {
            "anyOf": [
              {
                "type": "object",
                "properties": {
                  "kind": {
                    "type": "string",
                    "enum": [
                      "Title",
                      "Section-header",
                      "Text",
                      "List-item",
                      "Caption",
                      "Footnote",
                      "Page-header",
                      "Page-footer",
                      "Formula",
                      "Picture"
                    ]
                  },
                  "box": {
                    "type": "array",
                    "items": { "type": "integer", "minimum": 0, "maximum": 1000 },
                    "minItems": 4,
                    "maxItems": 4
                  },
                  "lines": { "type": "array", "items": { "type": "string" } }
                },
                "required": ["kind", "box", "lines"],
                "additionalProperties": false
              },
              {
                "type": "object",
                "properties": {
                  "kind": { "type": "string", "enum": ["Table"] },
                  "box": {
                    "type": "array",
                    "items": { "type": "integer", "minimum": 0, "maximum": 1000 },
                    "minItems": 4,
                    "maxItems": 4
                  },
                  "rows": {
                    "type": "array",
                    "items": { "type": "array", "items": { "type": "string" } }
                  }
                },
                "required": ["kind", "box", "rows"],
                "additionalProperties": false
              }
            ]
          }
        }
      },
      "required": ["regions"],
      "additionalProperties": false
    }
    ```

    If a server refuses the schema, ra-atr asks with the words alone. An answer looks like this:

    ``` json
    {
      "regions": [
        { "kind": "Section-header", "box": [118, 92, 431, 121], "lines": ["Income and costs"] },
        {
          "kind": "Text",
          "box": [118, 140, 882, 187],
          "lines": ["The year began with a debt that had stood since", "the harvest of 1733."]
        },
        {
          "kind": "Table",
          "box": [118, 210, 882, 402],
          "rows": [["Year", "Income", "Costs"], ["1734", "128", "96"]]
        }
      ]
    }
    ```

    The place of a region comes before its text. So ra-atr can draw the box while the text is still being written.

## What is different

- **The form of the answer does not matter.** ra-atr recognises Markdown, HTML, DocTags, and the forms that these models have
  of their own. It shows them all as headings, paragraphs, lists and tables.
- **Words** and **Attention** cannot be chosen, because these models do not say where a word stands.
- **Confidence** is shown, with vLLM, llama.cpp and Ollama alike. It says how sure the model was, and a model can be sure of
  text that it made up.
- **A model that repeats itself without end** is stopped, and the page is marked as incomplete.

## When something is wrong

| You see | Why |
|---|---|
| Fluent text that is not on the page | The model cannot read this hand, and goes on writing all the same. Try Swemotron-HTR |
| "�" in place of å, ä and ö | Surya 2.5 on vLLM 0.34.0. It writes them correctly on llama.cpp |
| "User-specified max_model_len (16384) is greater than the derived max_model_len" | Leave out `--max-model-len` |
| Hardly any text | The prompt may not suit the model. See what its makers recommend |
