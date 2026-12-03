import tkinter as tk
from tkinter import filedialog
import json

gameFPS = 240
windowFPS = 240
respawn_seconds = 0
time_unit = "frames"

def convert_json():
    root = tk.Tk()
    root.withdraw()

    # source_json = "../test/data/Cataclysm.json"
    # out_json = "test/data/Cataclysm_nandl.json"

    source_json = filedialog.askopenfilename(
    title="Select a JSON file",
    initialdir="/",  # Starting directory (optional)
    filetypes=(
        ("JSON files", "*.json"),
        ("All files", "*.*"),
    ),
)

    source_json = "../test/data/Cataclysm.json"

    out_json = "test/data/Cataclysm_nandl.json"

    data = json.load(open(source_json))

    out_data = {
        "format": "nandl-calculator",
        "version": 1,
        "settings":{
            "gameFps": gameFPS,
            "windowFps": windowFPS,
            "respawnSeconds": respawn_seconds,
            "timeUnit": time_unit
        },
        "frameWindows":[]
    }

    input_i = 1
    for item in data["marks"]:
        frame_window = {
            "input":input_i,
            "timePosition":item["frame"],
            "frameWindow":item["window"]
        }
        out_data["frameWindows"].append(frame_window)
        input_i += 1

    json.dump(out_data, open(out_json, "w"))

if __name__ == '__main__':
    convert_json()