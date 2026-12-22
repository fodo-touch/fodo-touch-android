
package com.fodotouch.editor;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(FodoStoragePlugin.class);
        super.onCreate(savedInstanceState);
    }
}

