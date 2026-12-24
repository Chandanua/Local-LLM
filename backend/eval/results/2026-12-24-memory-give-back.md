# The memory the laptop brain costs Windows, 24 December 2026

Laptop: 15.6 GB of memory; Docker, the model server and the work box share one Linux machine of 5.8 GB (WSL). Model qwen3.5:4b, fully on the graphics card.
Three rounds: put the model away, load it, two answers (about 1,500 words to read, 60 tokens to write), give the file copies back (`src/llm/vm.js`), wait 40 s, two answers.

| | round 1 | round 2 | round 3 |
|---|---|---|---|
| Windows free before the load | 4878 MB | 3462 MB | 2985 MB |
| loading | 7.8 s | 5.0 s | 4.7 s |
| Windows free after the load | 644 MB | 799 MB | 847 MB |
| answers before | 1900, 1841 ms | 1939, 1778 ms | 1927, 1889 ms |
| given back | 3218 MB in 1.2 s | 3041 MB in 1.2 s | 3184 MB in 1.2 s |
| 3 GB free again after | 12.1 s | 14.1 s | 12.1 s |
| Windows free 40 s later | 3742 MB | 3607 MB | 3889 MB |
| answers afterwards | 2798, 1792 ms | 3059, 1792 ms | 2877, 1795 ms |

- Loading leaves a 3.3 GB copy of the model file in Linux that nobody needs any more. WSL gives such copies back only after ten quiet minutes
  (`ConfigureMemoryReduction`, https://github.com/microsoft/WSL/blob/2.6.3/src/linux/init/main.cpp). Until then this PC had 0.6 to 0.9 GB free.
- Price: the first answer afterwards takes about one second longer, once. The model stays 100% on the card; 1 to 25 MB more were swapped out in Linux.
- The guard against a full model server (`src/llm/kept.js`) had loaded the model again twice in 34 seconds in the second Offline exam: it counted 2202 and 810 MB
  where the server kept 1232 and 369 MB. Now the count only makes it look; it loads again only when less than 2.2 GB are really left in the Linux machine.
- The clean way is a start option of the model server that the owner can set (STATUS, step 0b). Then there is nothing to give back, and this does nothing.
